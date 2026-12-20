package org.traccar.session.state;

/** Tracks one excursion outside all of a device's assigned route areas. */
public class RouteDeviationState {

    private long firstOutsideTime;
    private long lastOutsideTime;
    private int outsideCount;
    private boolean notified;

    public void onRoute() {
        firstOutsideTime = 0;
        lastOutsideTime = 0;
        outsideCount = 0;
        notified = false;
    }

    public boolean outside(long fixTime, long minimumDuration, long maximumGap) {
        if (fixTime <= lastOutsideTime) {
            return false;
        }
        if (outsideCount == 0 || fixTime - lastOutsideTime > maximumGap) {
            firstOutsideTime = fixTime;
            outsideCount = 1;
        } else {
            outsideCount++;
        }
        lastOutsideTime = fixTime;
        if (!notified && outsideCount >= 2 && fixTime - firstOutsideTime >= minimumDuration) {
            notified = true;
            return true;
        }
        return false;
    }

}
