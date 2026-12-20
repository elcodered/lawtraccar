package org.traccar.helper.model;

import org.traccar.storage.Storage;

import java.util.HashSet;
import java.util.Map;
import java.util.Set;

public final class NotificationAssignmentUtil {

    private NotificationAssignmentUtil() {
    }

    public static Set<Long> getGroupAncestors(long groupId, Map<Long, Long> parentByGroup) {
        Set<Long> result = new HashSet<>();
        for (int depth = 0; groupId > 0 && depth < Storage.MAX_GROUP_DEPTH && result.add(groupId); depth++) {
            groupId = parentByGroup.getOrDefault(groupId, 0L);
        }
        return result;
    }

}
