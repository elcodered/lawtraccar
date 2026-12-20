/*
 * Copyright 2016 - 2026 Anton Tananaev (anton@traccar.org)
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package org.traccar.api.resource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.traccar.api.ExtendedObjectResource;
import org.traccar.helper.model.NotificationAssignmentUtil;
import org.traccar.model.Device;
import org.traccar.model.Event;
import org.traccar.model.Geofence;
import org.traccar.model.Group;
import org.traccar.model.ManagedUser;
import org.traccar.model.Notification;
import org.traccar.model.Permission;
import org.traccar.model.Typed;
import org.traccar.model.User;
import org.traccar.notification.NotificationMessage;
import org.traccar.notification.NotificatorManager;
import org.traccar.storage.StorageException;
import org.traccar.storage.query.Columns;
import org.traccar.storage.query.Condition;
import org.traccar.storage.query.Request;

import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutionException;
import java.util.stream.Collectors;

@Path("notifications")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class NotificationResource extends ExtendedObjectResource<Notification> {

    private static final Logger LOGGER = LoggerFactory.getLogger(NotificationResource.class);

    @Inject
    private NotificatorManager notificatorManager;

    public NotificationResource() {
        super(Notification.class, "description", List.of("description"));
    }

    public record DeviceAssignment(long deviceId, boolean direct, boolean inherited, boolean geofenceAssigned) {
    }

    @GET
    @Path("{id}/assignments")
    public List<DeviceAssignment> getAssignments(@PathParam("id") long notificationId) throws StorageException {
        permissionsService.checkPermission(Notification.class, getUserId(), notificationId);
        Notification notification = storage.getObject(Notification.class, new Request(
                new Columns.Include("id"), new Condition.Equals("id", notificationId)));
        if (notification == null) {
            throw new WebApplicationException(Response.Status.NOT_FOUND);
        }

        Condition deviceCondition = permissionsService.notAdmin(getUserId())
                ? new Condition.Permission(User.class, getUserId(), Device.class) : null;
        List<Device> devices = storage.getObjects(Device.class, new Request(
                new Columns.Include("id", "groupId"), deviceCondition));
        List<Group> groups = storage.getObjects(Group.class, new Request(
                new Columns.Include("id", "groupId")));
        Map<Long, Long> parentByGroup = new HashMap<>();
        for (Group group : groups) {
            parentByGroup.put(group.getId(), group.getGroupId());
        }

        Set<Long> directNotifications = new HashSet<>();
        for (Permission permission : storage.getPermissions(List.of(new Permission(Device.class, 0, Notification.class, notificationId)))) {
            directNotifications.add(permission.getOwnerId());
        }
        Set<Long> groupNotifications = new HashSet<>();
        for (Permission permission : storage.getPermissions(List.of(new Permission(Group.class, 0, Notification.class, notificationId)))) {
            groupNotifications.add(permission.getOwnerId());
        }
        Set<Long> directGeofences = new HashSet<>();
        for (Permission permission : storage.getPermissions(List.of(new Permission(Device.class, 0, Geofence.class, 0)))) {
            directGeofences.add(permission.getOwnerId());
        }
        Set<Long> groupGeofences = new HashSet<>();
        for (Permission permission : storage.getPermissions(List.of(new Permission(Group.class, 0, Geofence.class, 0)))) {
            groupGeofences.add(permission.getOwnerId());
        }

        List<DeviceAssignment> result = new ArrayList<>(devices.size());
        for (Device device : devices) {
            Set<Long> ancestors = NotificationAssignmentUtil.getGroupAncestors(device.getGroupId(), parentByGroup);
            result.add(new DeviceAssignment(
                    device.getId(), directNotifications.contains(device.getId()),
                    ancestors.stream().anyMatch(groupNotifications::contains),
                    directGeofences.contains(device.getId()) || ancestors.stream().anyMatch(groupGeofences::contains)));
        }
        return result;
    }

    @GET
    @Path("types")
    public Collection<Typed> get() {
        List<Typed> types = new LinkedList<>();
        Field[] fields = Event.class.getDeclaredFields();
        for (Field field : fields) {
            if (Modifier.isStatic(field.getModifiers()) && field.getName().startsWith("TYPE_")) {
                try {
                    types.add(new Typed(field.get(null).toString()));
                } catch (IllegalArgumentException | IllegalAccessException error) {
                    LOGGER.warn("Get event types error", error);
                }
            }
        }
        return types;
    }

    @GET
    @Path("notificators")
    public Collection<Typed> getNotificators(@QueryParam("announcement") boolean announcement) {
        Set<String> announcementsUnsupported = Set.of("command", "web");
        return notificatorManager.getAllNotificatorTypes().stream()
                .filter(typed -> !announcement || !announcementsUnsupported.contains(typed.type()))
                .collect(Collectors.toUnmodifiableSet());
    }

    @POST
    @Path("test")
    public Response testMessage() throws ExecutionException, InterruptedException, StorageException {
        User user = permissionsService.getUser(getUserId());
        for (Typed method : notificatorManager.getAllNotificatorTypes()) {
            notificatorManager.getNotificator(method.type()).sendAsync(null, user, new Event("test", 0), null).get();
        }
        return Response.noContent().build();
    }

    @POST
    @Path("test/{notificator}")
    public Response testMessage(@PathParam("notificator") String notificator)
            throws ExecutionException, InterruptedException, StorageException {
        User user = permissionsService.getUser(getUserId());
        notificatorManager.getNotificator(notificator).sendAsync(null, user, new Event("test", 0), null).get();
        return Response.noContent().build();
    }

    @POST
    @Path("send/{notificator}")
    public Response sendMessage(
            @PathParam("notificator") String notificator, @QueryParam("userId") List<Long> userIds,
            NotificationMessage message) throws ExecutionException, InterruptedException, StorageException {
        permissionsService.checkManager(getUserId());
        List<User> users;
        if (userIds.isEmpty()) {
            if (permissionsService.notAdmin(getUserId())) {
                users = storage.getObjects(User.class, new Request(new Columns.All(),
                        new Condition.Permission(User.class, getUserId(), ManagedUser.class).excludeGroups()));
            } else {
                users = storage.getObjects(User.class, new Request(new Columns.All()));
            }
        } else {
            users = new ArrayList<>();
            for (long userId : userIds) {
                var conditions = new LinkedList<Condition>();
                conditions.add(new Condition.Equals("id", userId));
                if (permissionsService.notAdmin(getUserId())) {
                    conditions.add(new Condition.Permission(
                            User.class, getUserId(), ManagedUser.class).excludeGroups());
                }
                users.add(storage.getObject(
                        User.class, new Request(new Columns.All(), Condition.merge(conditions))));
            }
        }
        for (User user : users) {
            if (!user.getTemporary()) {
                notificatorManager.getNotificator(notificator).sendAsync(user, message, null, null).get();
            }
        }
        return Response.noContent().build();
    }

}
