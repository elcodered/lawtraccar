package org.traccar.api;

import org.junit.jupiter.api.Test;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
import org.traccar.config.Config;
import org.traccar.config.Keys;
import org.traccar.storage.StorageException;

import jakarta.ws.rs.core.MediaType;
import java.util.concurrent.CompletionException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

public class ResourceErrorHandlerTest {

    private ResourceErrorHandler handler(boolean stackTraces) {
        Config config = mock(Config.class);
        when(config.getBoolean(Keys.WEB_SHOW_STACK_TRACES)).thenReturn(stackTraces);
        return new ResourceErrorHandler(config);
    }

    private PSQLException duplicate(String constraint) {
        return new PSQLException(new ServerErrorMessage(
                "SERROR\0C23505\0Mduplicate key\0n" + constraint + "\0\0"));
    }

    @Test
    public void duplicateEmailReturnsFriendlyConflictEvenWithDebugStackTraces() {
        for (boolean stackTraces : new boolean[] {false, true}) {
            var response = handler(stackTraces).toResponse(new StorageException(duplicate("tc_users_email_key")));

            assertEquals(409, response.getStatus());
            assertEquals(MediaType.TEXT_PLAIN_TYPE, response.getMediaType());
            assertEquals("This email address is already in use. "
                    + "Edit the existing user or use a different email address.", response.getEntity());
        }
    }

    @Test
    public void duplicateEmailInsideAsyncWrapperReturnsConflict() {
        var response = handler(true).toResponse(
                new CompletionException(new StorageException(duplicate("tc_users_email_key"))));

        assertEquals(409, response.getStatus());
    }

    @Test
    public void unrelatedUniqueConstraintKeepsExistingErrorHandling() {
        var response = handler(false).toResponse(new StorageException(duplicate("tc_devices_uniqueid_key")));

        assertEquals(400, response.getStatus());
        assertTrue(response.getEntity().toString().contains("duplicate key"));
    }

    @Test
    public void ordinaryErrorsKeepExistingErrorHandling() {
        var response = handler(false).toResponse(new IllegalArgumentException("Invalid request"));

        assertEquals(400, response.getStatus());
        assertEquals("Invalid request", response.getEntity());
    }
}
