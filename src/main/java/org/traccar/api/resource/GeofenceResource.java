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

import org.traccar.api.ExtendedObjectResource;
import org.traccar.geofence.GeofenceMultiPolyline;
import org.traccar.model.BaseModel;
import org.traccar.model.Device;
import org.traccar.model.Geofence;
import org.traccar.model.Group;
import org.traccar.model.Permission;
import org.traccar.model.User;
import org.traccar.session.ConnectionManager;
import org.traccar.session.cache.CacheManager;
import org.traccar.storage.query.Columns;
import org.traccar.storage.query.Condition;
import org.traccar.storage.query.Request;

import jakarta.inject.Inject;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Path("geofences")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class GeofenceResource extends ExtendedObjectResource<Geofence> {

    @Inject
    private CacheManager cacheManager;

    @Inject
    private ConnectionManager connectionManager;

    public record MergeRequest(List<Long> ids, String name) {
    }

    public GeofenceResource() {
        super(Geofence.class, "name", List.of("name"));
    }

    private static String lineContent(String area) {
        if (area.startsWith("LINESTRING")) {
            return area.substring(area.indexOf('('));
        }
        if (area.startsWith("MULTILINESTRING")) {
            String content = area.substring(area.indexOf('(') + 1, area.lastIndexOf(')')).trim();
            return content;
        }
        throw new IllegalArgumentException("Only line geofences can be merged");
    }

    @Path("merge")
    @POST
    public Response merge(MergeRequest request) throws Exception {
        if (request == null || request.ids() == null || request.ids().size() < 2
                || request.ids().stream().anyMatch(id -> id == null || id <= 0)
                || new HashSet<>(request.ids()).size() != request.ids().size()
                || request.name() == null || request.name().isBlank()) {
            throw new IllegalArgumentException("Select at least two geofences and enter a name");
        }

        permissionsService.checkEdit(getUserId(), Geofence.class, false, false);
        List<Geofence> geofences = new ArrayList<>();
        for (long id : request.ids()) {
            permissionsService.checkPermission(Geofence.class, getUserId(), id);
            Geofence geofence = storage.getObject(Geofence.class, new Request(
                    new Columns.All(), new Condition.Equals("id", id)));
            if (geofence == null) {
                throw new IllegalArgumentException("A selected geofence no longer exists");
            }
            geofences.add(geofence);
        }

        Geofence target = geofences.get(0);
        Set<Long> targetUsers = new HashSet<>(storage.getPermissions(List.of(new Permission(User.class, 0, Geofence.class, target.getId())))
                .stream().map(Permission::getOwnerId).toList());
        StringBuilder lines = new StringBuilder();
        for (Geofence geofence : geofences) {
            if (geofence.getCalendarId() != target.getCalendarId()
                    || geofence.getDouble("polylineDistance", 25.0)
                    != target.getDouble("polylineDistance", 25.0)
                    || geofence.getDouble("floor") != target.getDouble("floor")
                    || geofence.getDouble("ceiling") != target.getDouble("ceiling")) {
                throw new IllegalArgumentException("Selected geofences have different monitoring settings");
            }
            Set<Long> users = new HashSet<>(storage.getPermissions(List.of(new Permission(User.class, 0, Geofence.class, geofence.getId())))
                    .stream().map(Permission::getOwnerId).toList());
            if (!users.equals(targetUsers)) {
                throw new IllegalArgumentException("Selected geofences belong to different users");
            }
            if (!lines.isEmpty()) {
                lines.append(", ");
            }
            lines.append(lineContent(geofence.getArea()));
        }
        String area = "MULTILINESTRING (" + lines + ")";
        if (area.length() > 100000) {
            throw new IllegalArgumentException("Merged route exceeds the maximum geofence size");
        }
        new GeofenceMultiPolyline(area, target.getDouble("polylineDistance", 25.0));

        List<Permission> links = new ArrayList<>();
        for (Class<? extends BaseModel> type : List.<Class<? extends BaseModel>>of(Device.class, Group.class)) {
            Set<Long> existing = new HashSet<>(storage.getPermissions(List.of(new Permission(type, 0, Geofence.class, target.getId())))
                    .stream().map(Permission::getOwnerId).toList());
            for (Geofence source : geofences.subList(1, geofences.size())) {
                for (Permission link : storage.getPermissions(List.of(new Permission(type, 0, Geofence.class, source.getId())))) {
                    if (existing.add(link.getOwnerId())) {
                        links.add(new Permission(type, link.getOwnerId(), Geofence.class, target.getId()));
                    }
                }
            }
        }

        target.setName(request.name().trim());
        target.setArea(area);
        update(target);
        for (Permission link : links) {
            storage.addPermission(link);
            cacheManager.invalidatePermission(true, link.getOwnerClass(), link.getOwnerId(),
                    Geofence.class, target.getId(), true);
            connectionManager.invalidatePermission(true, link.getOwnerClass(), link.getOwnerId(),
                    Geofence.class, target.getId(), true);
        }
        for (Geofence source : geofences.subList(1, geofences.size())) {
            remove(source.getId());
        }
        return Response.ok(target).build();
    }

}
