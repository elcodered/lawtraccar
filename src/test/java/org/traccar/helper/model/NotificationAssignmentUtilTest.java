package org.traccar.helper.model;

import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

public class NotificationAssignmentUtilTest {

    @Test
    public void resolvesParentGroupsWithoutCycling() {
        assertEquals(Set.of(3L, 2L, 1L), NotificationAssignmentUtil.getGroupAncestors(
                3, Map.of(3L, 2L, 2L, 1L, 1L, 0L)));
        assertEquals(Set.of(3L, 2L), NotificationAssignmentUtil.getGroupAncestors(
                3, Map.of(3L, 2L, 2L, 3L)));
        assertEquals(Set.of(), NotificationAssignmentUtil.getGroupAncestors(0, Map.of()));
    }

}
