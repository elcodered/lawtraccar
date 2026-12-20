package org.traccar.session.state;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

public class RouteDeviationStateTest {

    @Test
    public void confirmsOnceAfterTwoOutsidePositionsAndOneMinute() {
        var state = new RouteDeviationState();
        assertFalse(state.outside(1_000, 60_000, 180_000));
        assertFalse(state.outside(31_000, 60_000, 180_000));
        assertTrue(state.outside(61_000, 60_000, 180_000));
        assertFalse(state.outside(91_000, 60_000, 180_000));
    }

    @Test
    public void resetsOnlyAfterReturningToRoute() {
        var state = new RouteDeviationState();
        assertFalse(state.outside(1_000, 60_000, 180_000));
        assertTrue(state.outside(61_000, 60_000, 180_000));
        state.onRoute();
        assertFalse(state.outside(121_000, 60_000, 180_000));
        assertTrue(state.outside(181_000, 60_000, 180_000));
    }

    @Test
    public void ignoresDuplicateTimesAndLongSignalGaps() {
        var state = new RouteDeviationState();
        assertFalse(state.outside(1_000, 60_000, 180_000));
        assertFalse(state.outside(1_000, 60_000, 180_000));
        assertFalse(state.outside(301_000, 60_000, 180_000));
        assertTrue(state.outside(361_000, 60_000, 180_000));
    }

}
