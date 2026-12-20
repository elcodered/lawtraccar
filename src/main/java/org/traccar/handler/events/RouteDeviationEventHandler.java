package org.traccar.handler.events;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.traccar.model.Event;
import org.traccar.model.Geofence;
import org.traccar.model.Position;
import org.traccar.model.RouteAuthorization;
import org.traccar.route.RouteAuthorizationService;
import org.traccar.session.cache.CacheManager;
import org.traccar.session.state.RouteDeviationState;
import org.traccar.storage.StorageException;

import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** Emits one alert per confirmed excursion, using the same assigned geofences as the route status UI. */
@Singleton
public class RouteDeviationEventHandler extends BasePositionEventHandler {

    private static final Logger LOGGER = LoggerFactory.getLogger(RouteDeviationEventHandler.class);

    private static final long MINIMUM_OUTSIDE_DURATION = 60_000;
    private static final long MAXIMUM_POSITION_GAP = 180_000;
    private static final long MAXIMUM_POSITION_AGE = 300_000;
    private static final double MAXIMUM_ACCURACY = 100;

    private final ConcurrentHashMap<Long, RouteDeviationState> states = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, Long> approvalIds = new ConcurrentHashMap<>();
    private final RouteAuthorizationService authorizations;

    @Inject
    public RouteDeviationEventHandler(CacheManager cacheManager, RouteAuthorizationService authorizations) {
        super(cacheManager);
        this.authorizations = authorizations;
    }

    private boolean usable(Position position) {
        return position != null && position.getValid() && !position.getOutdated()
                && position.getFixTime() != null && position.getServerTime() != null
                && position.getServerTime().getTime() - position.getFixTime().getTime() <= MAXIMUM_POSITION_AGE
                && position.getFixTime().getTime() - position.getServerTime().getTime() <= MAXIMUM_POSITION_AGE
                && (position.getAccuracy() <= 0 || position.getAccuracy() <= MAXIMUM_ACCURACY);
    }

    @Override
    protected void onPosition(Position position, Position lastPosition, Callback callback) {
        long deviceId = position.getDeviceId();
        boolean subscribed = cacheManager.getDeviceNotifications(deviceId).stream()
                .anyMatch(notification -> Event.TYPE_OUT_OF_ROUTE.equals(notification.getType()));
        Set<Geofence> geofences = cacheManager.getDeviceObjects(deviceId, Geofence.class);
        if (!subscribed || geofences.isEmpty()) {
            states.remove(deviceId);
            approvalIds.remove(deviceId);
            return;
        }
        if (!usable(position)) {
            return;
        }

        RouteDeviationState state = states.computeIfAbsent(deviceId, ignored -> new RouteDeviationState());
        boolean onRoute = position.getGeofenceIds() != null && !position.getGeofenceIds().isEmpty();
        if (onRoute) {
            state.onRoute();
            approvalIds.remove(deviceId);
            return;
        }

        RouteAuthorization approval;
        try {
            approval = authorizations.findApproved(deviceId, position.getFixTime());
        } catch (StorageException error) {
            LOGGER.warn("Unable to check route authorization for device {}", deviceId, error);
            return;
        }
        Long previousApprovalId = approvalIds.put(deviceId, approval == null ? 0L : approval.getId());
        boolean approvalChanged = previousApprovalId != null
                && previousApprovalId != (approval == null ? 0L : approval.getId());
        if (approvalChanged) {
            state.onRoute();
        }

        // Restore the first outside observation after a server restart when it is still recent.
        if (!approvalChanged && lastPosition != null && usable(lastPosition)
                && (lastPosition.getGeofenceIds() == null || lastPosition.getGeofenceIds().isEmpty())) {
            state.outside(lastPosition.getFixTime().getTime(),
                    MINIMUM_OUTSIDE_DURATION, MAXIMUM_POSITION_GAP);
        }
        if (state.outside(position.getFixTime().getTime(), MINIMUM_OUTSIDE_DURATION, MAXIMUM_POSITION_GAP)) {
            Event event = new Event(Event.TYPE_OUT_OF_ROUTE, position);
            event.setEventTime(position.getFixTime());
            if (approval != null) {
                event.set("routeAuthorizationId", approval.getId());
                event.set("routeAuthorizationStatus", "approved");
                event.set("routeAuthorizationPurpose", approval.getPurpose());
            }
            callback.eventDetected(event);
        }
    }

}
