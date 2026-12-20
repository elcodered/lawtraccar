package org.traccar.geofence;

import org.junit.jupiter.api.Test;

import java.text.ParseException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

public class GeofenceMultiPolylineTest {

    @Test
    public void testMultiPolylineWkt() throws ParseException {
        String wkt = "MULTILINESTRING ((9.0 125.0, 9.1 125.1), (9.2 125.2, 9.3 125.3))";
        assertEquals(wkt, new GeofenceMultiPolyline(wkt, 50).toWkt());
    }

    @Test
    public void testContainsAnyLine() throws ParseException {
        GeofenceGeometry geometry = new GeofenceMultiPolyline(
                "MULTILINESTRING ((9.0 125.0, 9.0 125.01), (9.02 125.0, 9.02 125.01))", 50);

        assertTrue(geometry.containsPoint(9.0002, 125.005));
        assertTrue(geometry.containsPoint(9.0202, 125.005));
        assertFalse(geometry.containsPoint(9.01, 125.005));
    }

    @Test
    public void testIntersectsAnyLine() throws ParseException {
        GeofenceGeometry geometry = new GeofenceMultiPolyline(
                "MULTILINESTRING ((9.0 125.0, 9.0 125.01), (9.02 125.0, 9.02 125.01))", 50);

        assertTrue(geometry.intersectsSegment(8.99, 125.005, 9.01, 125.005));
        assertTrue(geometry.intersectsSegment(9.01, 125.005, 9.03, 125.005));
        assertFalse(geometry.intersectsSegment(9.005, 125.02, 9.015, 125.02));
    }
}
