/*
 * Copyright 2026 Anton Tananaev (anton@traccar.org)
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package org.traccar.geofence;

import org.traccar.helper.DistanceCalculator;

import java.text.ParseException;
import java.util.ArrayList;
import java.util.List;

public class GeofenceMultiPolyline extends GeofenceGeometry {

    private final List<List<Coordinate>> lines;
    private final double polylineDistance;

    public GeofenceMultiPolyline(String wkt, double polylineDistance) throws ParseException {
        lines = fromWkt(wkt);
        calculateBoundary(lines.stream().flatMap(List::stream).toList(), polylineDistance);
        this.polylineDistance = polylineDistance;
    }

    @Override
    protected boolean containsPointInternal(double latitude, double longitude) {
        for (List<Coordinate> coordinates : lines) {
            for (int i = 1; i < coordinates.size(); i++) {
                if (DistanceCalculator.distanceToLine(
                        latitude, longitude,
                        coordinates.get(i - 1).lat(), coordinates.get(i - 1).lon(),
                        coordinates.get(i).lat(), coordinates.get(i).lon()) <= polylineDistance) {
                    return true;
                }
            }
        }
        return false;
    }

    @Override
    protected boolean intersectsSegmentInternal(
            double latitude1, double longitude1, double latitude2, double longitude2) {
        for (List<Coordinate> coordinates : lines) {
            if (intersectsEdges(coordinates, false, latitude1, longitude1, latitude2, longitude2)) {
                return true;
            }
        }
        return false;
    }

    @Override
    public double calculateArea() {
        return 0;
    }

    @Override
    public String toWkt() {
        StringBuilder result = new StringBuilder("MULTILINESTRING (");
        for (List<Coordinate> coordinates : lines) {
            result.append("(");
            for (Coordinate coordinate : coordinates) {
                result.append(coordinate.lat()).append(" ").append(coordinate.lon()).append(", ");
            }
            result.setLength(result.length() - 2);
            result.append("), ");
        }
        result.setLength(result.length() - 2);
        return result.append(")").toString();
    }

    private List<List<Coordinate>> fromWkt(String wkt) throws ParseException {
        if (!wkt.startsWith("MULTILINESTRING")) {
            throw new ParseException("Mismatch geometry type", 0);
        }
        int start = wkt.indexOf("((");
        int end = wkt.lastIndexOf("))");
        if (start < 0 || end <= start + 2) {
            throw new ParseException("No content", 0);
        }

        List<List<Coordinate>> result = new ArrayList<>();
        String content = wkt.substring(start + 2, end);
        for (String lineToken : content.split("\\)\\s*,\\s*\\(")) {
            List<Coordinate> coordinates = new ArrayList<>();
            for (String coordinateToken : lineToken.split(",")) {
                String[] values = coordinateToken.trim().split("\\s+");
                if (values.length != 2) {
                    throw new ParseException("Here must be two coordinates: " + coordinateToken, 0);
                }
                try {
                    coordinates.add(new Coordinate(
                            Double.parseDouble(values[0]), Double.parseDouble(values[1])));
                } catch (NumberFormatException error) {
                    throw new ParseException("Invalid coordinate: " + coordinateToken, 0);
                }
            }
            if (coordinates.size() < 2) {
                throw new ParseException("Each line must contain at least two coordinates", 0);
            }
            result.add(coordinates);
        }
        if (result.isEmpty()) {
            throw new ParseException("No content", 0);
        }
        return result;
    }
}
