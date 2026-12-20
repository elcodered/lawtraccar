package org.traccar.api.resource;

import org.traccar.api.BaseResource;
import org.traccar.model.Device;
import org.traccar.model.RouteAuthorization;
import org.traccar.model.User;
import org.traccar.storage.StorageException;
import org.traccar.storage.query.Columns;
import org.traccar.storage.query.Condition;
import org.traccar.storage.query.Order;
import org.traccar.storage.query.Request;

import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

@Path("route-authorizations")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class RouteAuthorizationResource extends BaseResource {

    private static final Set<String> PURPOSES = Set.of("family", "commute", "other");
    private static final Set<String> CONTACT_METHODS = Set.of("call", "sms", "inPerson", "other");
    private static final long MAX_DURATION = TimeUnit.DAYS.toMillis(2);

    private List<Device> accessibleDevices() throws StorageException {
        Condition access = permissionsService.notAdmin(getUserId())
                ? new Condition.Permission(User.class, getUserId(), Device.class) : null;
        return storage.getObjects(Device.class, new Request(new Columns.Include("id", "name"), access));
    }

    private static Condition deviceIdsCondition(List<Device> devices) {
        Condition result = null;
        for (Device device : devices) {
            Condition match = new Condition.Equals("deviceId", device.getId());
            result = result == null ? match : new Condition.Or(result, match);
        }
        return result;
    }

    @GET
    public List<RouteAuthorization> get(
            @QueryParam("deviceId") long deviceId, @QueryParam("keyword") String keyword,
            @QueryParam("status") String status, @QueryParam("limit") int limit,
            @QueryParam("offset") int offset) throws StorageException {
        permissionsService.checkManager(getUserId());
        if (offset < 0 || limit < 0 || limit > 200) {
            throw new IllegalArgumentException("Invalid page size or offset");
        }
        List<Device> devices = accessibleDevices();
        if (devices.isEmpty()) {
            return List.of();
        }
        List<Condition> conditions = new ArrayList<>();
        if (deviceId > 0) {
            permissionsService.checkPermission(Device.class, getUserId(), deviceId);
            conditions.add(new Condition.Equals("deviceId", deviceId));
        } else {
            conditions.add(deviceIdsCondition(devices));
        }
        if (keyword != null && !keyword.isBlank()) {
            String query = keyword.trim();
            Condition match = new Condition.Contains(
                    List.of("driverName", "destination", "purpose", "contactMethod"), query);
            for (Device device : devices) {
                if (device.getName() != null
                        && device.getName().toLowerCase(Locale.ROOT).contains(query.toLowerCase(Locale.ROOT))) {
                    match = new Condition.Or(match, new Condition.Equals("deviceId", device.getId()));
                }
            }
            conditions.add(match);
        }
        Date now = new Date();
        if (status != null && !status.isBlank() && !"all".equals(status)) {
            Condition statusCondition = switch (status) {
                case "active" -> new Condition.And(
                        new Condition.Equals("status", "approved"),
                        new Condition.And(new Condition.Compare("startTime", "<=", now),
                                new Condition.Compare("endTime", ">", now)));
                case "scheduled" -> new Condition.And(new Condition.Equals("status", "approved"),
                        new Condition.Compare("startTime", ">", now));
                case "finished" -> new Condition.And(new Condition.Equals("status", "approved"),
                        new Condition.Compare("endTime", "<=", now));
                case "cancelled" -> new Condition.Equals("status", "cancelled");
                default -> throw new IllegalArgumentException("Unknown permission status");
            };
            conditions.add(statusCondition);
        }
        return storage.getObjects(RouteAuthorization.class, new Request(
                new Columns.All(), Condition.merge(conditions),
                new Order("startTime", true, limit == 0 ? 100 : limit, offset)));
    }

    @GET
    @Path("active")
    public List<RouteAuthorization> getActive() throws StorageException {
        permissionsService.checkManager(getUserId());
        Set<Long> accessibleDeviceIds = accessibleDevices().stream()
                .map(Device::getId).collect(Collectors.toSet());
        Date now = new Date();
        return storage.getObjects(RouteAuthorization.class, new Request(
                        new Columns.All(), new Condition.And(
                                new Condition.Equals("status", "approved"),
                                new Condition.And(
                                        new Condition.Compare("startTime", "<=", now),
                                        new Condition.Compare("endTime", ">", now)))))
                .stream().filter(item -> accessibleDeviceIds.contains(item.getDeviceId())).toList();
    }

    private static String required(String value, String field, int limit) {
        if (value == null || value.isBlank() || value.trim().length() > limit) {
            throw new IllegalArgumentException(field + " is required and must be at most " + limit + " characters");
        }
        return value.trim();
    }

    @POST
    public RouteAuthorization approve(
            @QueryParam("startNow") boolean startNow, RouteAuthorization input) throws StorageException {
        permissionsService.checkManager(getUserId());
        permissionsService.checkEdit(getUserId(), RouteAuthorization.class, true, false);
        if (input == null || input.getDeviceId() <= 0) {
            throw new IllegalArgumentException("Select a vehicle");
        }
        permissionsService.checkPermission(Device.class, getUserId(), input.getDeviceId());
        String driverName = required(input.getDriverName(), "Driver", 128);
        String destination = required(input.getDestination(), "Destination or area", 255);
        if (!PURPOSES.contains(input.getPurpose())) {
            throw new IllegalArgumentException("Choose family, commute, or other use");
        }
        if (!CONTACT_METHODS.contains(input.getContactMethod())) {
            throw new IllegalArgumentException("Choose how the driver contacted the manager");
        }
        Date now = new Date();
        Date startTime = startNow ? now : input.getStartTime();
        if (startTime == null) {
            throw new IllegalArgumentException("Choose a start time");
        }
        if (!startNow && startTime.getTime() < now.getTime() / 60_000 * 60_000) {
            throw new IllegalArgumentException("Start time has passed. Choose the current minute or later");
        }
        if (startTime.before(now)) {
            startTime = now;
        }
        if (input.getEndTime() == null || !input.getEndTime().after(startTime)) {
            throw new IllegalArgumentException("End time must be after the start time");
        }
        if (input.getEndTime().getTime() - startTime.getTime() > MAX_DURATION) {
            throw new IllegalArgumentException("One approval can cover at most 48 hours");
        }
        if (input.getApprovalNote() != null && input.getApprovalNote().trim().length() > 500) {
            throw new IllegalArgumentException("Approval note must be at most 500 characters");
        }
        RouteAuthorization item = new RouteAuthorization();
        item.setDeviceId(input.getDeviceId());
        item.setDriverName(driverName);
        item.setDestination(destination);
        item.setPurpose(input.getPurpose());
        item.setContactMethod(input.getContactMethod());
        item.setStartTime(startTime);
        item.setEndTime(input.getEndTime());
        item.setApprovalNote(input.getApprovalNote() == null ? null : input.getApprovalNote().trim());
        item.setStatus("approved");
        item.setApprovedBy(getUserId());
        item.setApprovedAt(now);
        item.setId(storage.addObject(item, new Request(new Columns.Exclude("id"))));
        return item;
    }

    public record Cancellation(String reason) { }

    @POST
    @Path("{id}/cancel")
    public RouteAuthorization cancel(@PathParam("id") long id, Cancellation cancellation) throws StorageException {
        permissionsService.checkManager(getUserId());
        permissionsService.checkEdit(getUserId(), RouteAuthorization.class, false, false);
        RouteAuthorization item = storage.getObject(RouteAuthorization.class, new Request(
                new Columns.All(), new Condition.Equals("id", id)));
        if (item == null) {
            throw new IllegalArgumentException("Approval not found");
        }
        permissionsService.checkPermission(Device.class, getUserId(), item.getDeviceId());
        if (!"approved".equals(item.getStatus())) {
            throw new IllegalArgumentException("Approval has already been cancelled");
        }
        if (!item.getEndTime().after(new Date())) {
            throw new IllegalArgumentException("Approval has already finished");
        }
        String reason = required(cancellation == null ? null : cancellation.reason(), "Cancellation reason", 500);
        item.setStatus("cancelled");
        item.setCancelledBy(getUserId());
        item.setCancelledAt(new Date());
        item.setCancellationReason(reason);
        storage.updateObject(item, new Request(
                new Columns.Include("status", "cancelledBy", "cancelledAt", "cancellationReason"),
                new Condition.And(new Condition.Equals("id", id),
                        new Condition.Equals("status", "approved"))));
        return item;
    }
}
