package org.traccar.route;

import org.traccar.model.RouteAuthorization;
import org.traccar.storage.Storage;
import org.traccar.storage.StorageException;
import org.traccar.storage.query.Columns;
import org.traccar.storage.query.Condition;
import org.traccar.storage.query.Request;

import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.util.Date;

@Singleton
public class RouteAuthorizationService {

    private final Storage storage;

    @Inject
    public RouteAuthorizationService(Storage storage) {
        this.storage = storage;
    }

    public RouteAuthorization findApproved(long deviceId, Date time) throws StorageException {
        return storage.getObject(RouteAuthorization.class, new Request(
                new Columns.All(), new Condition.And(
                        new Condition.And(
                                new Condition.Equals("deviceId", deviceId),
                                new Condition.Equals("status", "approved")),
                        new Condition.And(
                                new Condition.Compare("startTime", "<=", time),
                                new Condition.Compare("endTime", ">", time)))));
    }
}
