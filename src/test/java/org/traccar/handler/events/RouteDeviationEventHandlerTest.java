package org.traccar.handler.events;

import org.junit.jupiter.api.Test;
import org.traccar.model.Event;
import org.traccar.model.Geofence;
import org.traccar.model.Notification;
import org.traccar.model.Position;
import org.traccar.model.RouteAuthorization;
import org.traccar.route.RouteAuthorizationService;
import org.traccar.session.cache.CacheManager;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

public class RouteDeviationEventHandlerTest {

    private Position position(long time, Long... geofenceIds) {
        Position position = new Position();
        position.setDeviceId(1);
        position.setTime(new Date(time));
        position.setServerTime(new Date(time));
        position.setValid(true);
        position.setGeofenceIds(List.of(geofenceIds));
        return position;
    }

    @Test
    public void onlyAlertsAfterLeavingEveryAssignedAreaAndRearmsOnReturn() {
        CacheManager cache = mock(CacheManager.class);
        Geofence route = mock(Geofence.class);
        Notification notification = mock(Notification.class);
        when(notification.getType()).thenReturn(Event.TYPE_OUT_OF_ROUTE);
        when(cache.getDeviceNotifications(1)).thenReturn(Set.of(notification));
        when(cache.getDeviceObjects(1, Geofence.class)).thenReturn(Set.of(route));

        RouteDeviationEventHandler handler = new RouteDeviationEventHandler(cache, mock(RouteAuthorizationService.class));
        List<Event> events = new ArrayList<>();
        long time = 1_700_000_000_000L;

        handler.onPosition(position(time, 1L), null, events::add);
        handler.onPosition(position(time + 10_000, 2L), null, events::add);
        handler.onPosition(position(time + 20_000), null, events::add);
        handler.onPosition(position(time + 50_000), null, events::add);
        assertEquals(0, events.size());
        handler.onPosition(position(time + 80_000), null, events::add);
        handler.onPosition(position(time + 110_000), null, events::add);
        assertEquals(1, events.size());
        assertEquals(Event.TYPE_OUT_OF_ROUTE, events.getFirst().getType());
        assertEquals(time + 80_000, events.getFirst().getEventTime().getTime());

        handler.onPosition(position(time + 120_000, 1L), null, events::add);
        handler.onPosition(position(time + 130_000), null, events::add);
        handler.onPosition(position(time + 190_000), null, events::add);
        assertEquals(2, events.size());
    }

    @Test
    public void doesNotAlertWithoutSubscriptionOrReliableGps() {
        CacheManager cache = mock(CacheManager.class);
        Geofence route = mock(Geofence.class);
        Notification notification = mock(Notification.class);
        when(notification.getType()).thenReturn(Event.TYPE_OUT_OF_ROUTE);
        when(cache.getDeviceNotifications(1)).thenReturn(Set.of(notification));
        when(cache.getDeviceObjects(1, Geofence.class)).thenReturn(Set.of(route));
        RouteDeviationEventHandler handler = new RouteDeviationEventHandler(cache, mock(RouteAuthorizationService.class));
        List<Event> events = new ArrayList<>();
        long time = 1_700_000_000_000L;

        Position invalid = position(time);
        invalid.setValid(false);
        handler.onPosition(invalid, null, events::add);
        Position inaccurate = position(time + 60_000);
        inaccurate.setAccuracy(150);
        handler.onPosition(inaccurate, null, events::add);
        Position stale = position(time + 120_000);
        stale.setServerTime(new Date(time + 600_000));
        handler.onPosition(stale, null, events::add);
        assertEquals(0, events.size());
    }

    @Test
    public void marksApprovedExcursionAndRearmsAfterCancellation() throws Exception {
        CacheManager cache = mock(CacheManager.class);
        RouteAuthorizationService authorizations = mock(RouteAuthorizationService.class);
        Notification notification = mock(Notification.class);
        when(notification.getType()).thenReturn(Event.TYPE_OUT_OF_ROUTE);
        when(cache.getDeviceNotifications(1)).thenReturn(Set.of(notification));
        when(cache.getDeviceObjects(1, Geofence.class)).thenReturn(Set.of(mock(Geofence.class)));
        long time = 1_700_000_000_000L;
        RouteAuthorization approval = new RouteAuthorization();
        approval.setId(12);
        approval.setPurpose("family");
        approval.setEndTime(new Date(time + 300_000));
        when(authorizations.findApproved(eq(1L), any(Date.class)))
                .thenReturn(approval, approval, null, null);
        RouteDeviationEventHandler handler = new RouteDeviationEventHandler(cache, authorizations);
        List<Event> events = new ArrayList<>();

        handler.onPosition(position(time), null, events::add);
        handler.onPosition(position(time + 60_000), null, events::add);
        assertEquals("approved", events.getFirst().getString("routeAuthorizationStatus"));
        assertEquals(12, events.getFirst().getLong("routeAuthorizationId"));

        handler.onPosition(position(time + 70_000), null, events::add);
        handler.onPosition(position(time + 130_000), null, events::add);
        assertEquals(2, events.size());
        assertEquals(null, events.get(1).getString("routeAuthorizationStatus"));
    }

    @Test
    public void expiryRearmsEvenWithoutAnEarlierApprovedAlert() throws Exception {
        CacheManager cache = mock(CacheManager.class);
        RouteAuthorizationService authorizations = mock(RouteAuthorizationService.class);
        Notification notification = mock(Notification.class);
        when(notification.getType()).thenReturn(Event.TYPE_OUT_OF_ROUTE);
        when(cache.getDeviceNotifications(1)).thenReturn(Set.of(notification));
        when(cache.getDeviceObjects(1, Geofence.class)).thenReturn(Set.of(mock(Geofence.class)));
        RouteAuthorization approval = new RouteAuthorization();
        approval.setId(5);
        when(authorizations.findApproved(eq(1L), any(Date.class)))
                .thenReturn(approval, null, null);
        RouteDeviationEventHandler handler = new RouteDeviationEventHandler(cache, authorizations);
        List<Event> events = new ArrayList<>();
        long time = 1_700_000_000_000L;

        handler.onPosition(position(time), null, events::add);
        handler.onPosition(position(time + 10_000), null, events::add);
        handler.onPosition(position(time + 70_000), null, events::add);

        assertEquals(1, events.size());
        assertEquals(null, events.getFirst().getString("routeAuthorizationStatus"));
    }

}
