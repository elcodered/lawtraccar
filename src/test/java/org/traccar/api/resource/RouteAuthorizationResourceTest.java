package org.traccar.api.resource;

import org.junit.jupiter.api.Test;
import org.traccar.api.security.PermissionsService;
import org.traccar.model.Device;
import org.traccar.model.RouteAuthorization;
import org.traccar.storage.Storage;
import org.traccar.storage.query.Request;

import java.util.Date;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

public class RouteAuthorizationResourceTest {

    private static final long MANAGER_ID = 7;

    private static class TestResource extends RouteAuthorizationResource {

        TestResource(Storage storage, PermissionsService permissions) {
            this.storage = storage;
            this.permissionsService = permissions;
        }

        @Override
        protected long getUserId() {
            return MANAGER_ID;
        }
    }

    private RouteAuthorization input() {
        RouteAuthorization input = new RouteAuthorization();
        input.setDeviceId(4);
        input.setDriverName("Driver One");
        input.setPurpose("family");
        input.setDestination("Beach area");
        input.setContactMethod("call");
        input.setStartTime(new Date(System.currentTimeMillis() + TimeUnit.HOURS.toMillis(1)));
        input.setEndTime(new Date(System.currentTimeMillis() + TimeUnit.HOURS.toMillis(3)));
        input.setStatus("cancelled");
        input.setApprovedBy(999);
        return input;
    }

    @Test
    public void managerRecordsImmediateApprovalUsingServerOwnedAuditFields() throws Exception {
        Storage storage = mock(Storage.class);
        PermissionsService permissions = mock(PermissionsService.class);
        when(storage.addObject(any(RouteAuthorization.class), any(Request.class))).thenReturn(23L);

        RouteAuthorization result = new TestResource(storage, permissions).approve(false, input());

        verify(permissions).checkManager(MANAGER_ID);
        verify(permissions).checkPermission(Device.class, MANAGER_ID, 4);
        assertEquals(23, result.getId());
        assertEquals("approved", result.getStatus());
        assertEquals(MANAGER_ID, result.getApprovedBy());
        assertEquals("call", result.getContactMethod());
    }

    @Test
    public void nonManagerCannotCreateApproval() throws Exception {
        Storage storage = mock(Storage.class);
        PermissionsService permissions = mock(PermissionsService.class);
        doThrow(new SecurityException("Manager access required"))
                .when(permissions).checkManager(MANAGER_ID);

        assertThrows(SecurityException.class, () -> new TestResource(storage, permissions).approve(false, input()));

        verify(permissions).checkManager(MANAGER_ID);
        verify(storage, never())
                .addObject(any(RouteAuthorization.class), any(Request.class));
    }

    @Test
    public void immediateApprovalUsesServerTimeEvenWhenFormStartIsStale() throws Exception {
        Storage storage = mock(Storage.class);
        PermissionsService permissions = mock(PermissionsService.class);
        RouteAuthorization input = input();
        input.setStartTime(new Date(System.currentTimeMillis() - TimeUnit.HOURS.toMillis(1)));
        long before = System.currentTimeMillis();

        RouteAuthorization result = new TestResource(storage, permissions).approve(true, input);

        assertTrue(result.getStartTime().getTime() >= before);
        assertTrue(result.getStartTime().getTime() <= System.currentTimeMillis());
    }

    @Test
    public void activeApprovalsOnlyIncludeAccessibleVehicles() throws Exception {
        Storage storage = mock(Storage.class);
        PermissionsService permissions = mock(PermissionsService.class);
        when(permissions.notAdmin(MANAGER_ID)).thenReturn(true);
        Device accessible = new Device();
        accessible.setId(4);
        RouteAuthorization allowed = input();
        RouteAuthorization hidden = input();
        hidden.setDeviceId(99);
        when(storage.getObjects(eq(Device.class), any(Request.class))).thenReturn(List.of(accessible));
        when(storage.getObjects(eq(RouteAuthorization.class), any(Request.class)))
                .thenReturn(List.of(allowed, hidden));

        List<RouteAuthorization> result = new TestResource(storage, permissions).getActive();

        assertEquals(List.of(allowed), result);
        verify(permissions).checkManager(MANAGER_ID);
    }

    @Test
    public void managerCanListPermissionsWithoutSelectingVehicle() throws Exception {
        Storage storage = mock(Storage.class);
        PermissionsService permissions = mock(PermissionsService.class);
        Device device = new Device();
        device.setId(4);
        device.setName("Vehicle Four");
        RouteAuthorization approval = input();
        when(storage.getObjects(eq(Device.class), any(Request.class))).thenReturn(List.of(device));
        when(storage.getObjects(eq(RouteAuthorization.class), any(Request.class)))
                .thenReturn(List.of(approval));

        List<RouteAuthorization> result = new TestResource(storage, permissions)
                .get(0, null, "all", 100, 0);

        assertEquals(List.of(approval), result);
        verify(permissions).checkManager(MANAGER_ID);
    }
}
