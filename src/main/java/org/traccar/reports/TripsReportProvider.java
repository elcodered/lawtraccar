/*
 * Copyright 2016 - 2022 Anton Tananaev (anton@traccar.org)
 * Copyright 2016 Andrey Kunitsyn (andrey@traccar.org)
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
package org.traccar.reports;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.poi.ss.util.WorkbookUtil;
import org.traccar.api.security.PermissionsService;
import org.traccar.config.Config;
import org.traccar.config.Keys;
import org.traccar.helper.model.AttributeUtil;
import org.traccar.helper.model.DeviceUtil;
import org.traccar.helper.model.PositionUtil;
import org.traccar.model.Device;
import org.traccar.model.Event;
import org.traccar.model.Group;
import org.traccar.model.Position;
import org.traccar.reports.common.ReportUtils;
import org.traccar.reports.common.TripsConfig;
import org.traccar.reports.model.DeviceReportSection;
import org.traccar.reports.model.TripReportItem;
import org.traccar.reports.model.TripsSummaryReportItem;
import org.traccar.storage.DatabaseStorage;
import org.traccar.storage.QueryBuilder;
import org.traccar.storage.Storage;
import org.traccar.storage.StorageException;
import org.traccar.storage.query.Columns;
import org.traccar.storage.query.Condition;
import org.traccar.storage.query.Request;

import jakarta.inject.Inject;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Paths;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;

public class TripsReportProvider {

    private final Config config;
    private final ReportUtils reportUtils;
    private final Storage storage;
    private final PermissionsService permissionsService;
    private final DataSource dataSource;
    private final ObjectMapper objectMapper;
    private final String databaseType;

    @Inject
    public TripsReportProvider(
            Config config, ReportUtils reportUtils, Storage storage, PermissionsService permissionsService,
            DataSource dataSource, ObjectMapper objectMapper) {
        this.config = config;
        this.reportUtils = reportUtils;
        this.storage = storage;
        this.permissionsService = permissionsService;
        this.dataSource = dataSource;
        this.objectMapper = objectMapper;
        try (var connection = dataSource.getConnection()) {
            databaseType = connection.getMetaData().getDatabaseProductName();
        } catch (SQLException e) {
            throw new RuntimeException(e);
        }
    }

    public Collection<TripReportItem> getObjects(
            long userId, Collection<Long> deviceIds, Collection<Long> groupIds,
            Date from, Date to) throws StorageException {
        reportUtils.checkPeriodLimit(from, to);

        ArrayList<TripReportItem> result = new ArrayList<>();
        for (Device device: DeviceUtil.getAccessibleDevices(storage, userId, deviceIds, groupIds)) {
            result.addAll(reportUtils.detectTripsAndStops(device, from, to, TripReportItem.class));
        }
        reportUtils.geocodeReport(result);
        return result;
    }

    public Collection<TripsSummaryReportItem> getSummary(
            long userId, Collection<Long> deviceIds, Collection<Long> groupIds,
            Date from, Date to) throws StorageException {
        reportUtils.checkPeriodLimit(from, to);

        var devices = new ArrayList<>(
                DeviceUtil.getAccessibleDevices(storage, userId, deviceIds, groupIds));
        long fastThreshold = config.getLong(Keys.REPORT_FAST_THRESHOLD);
        if (storage instanceof DatabaseStorage
                && Duration.between(from.toInstant(), to.toInstant()).toSeconds() > fastThreshold) {
            return getFastSummary(devices, from, to);
        }

        var result = new ArrayList<TripsSummaryReportItem>();
        for (Device device : devices) {
            result.add(getSummary(device, from, to));
        }
        return result;
    }

    private List<Position> queryPositions(String query, List<Object> values) throws StorageException {
        QueryBuilder builder = null;
        try {
            builder = QueryBuilder.create(config, dataSource, objectMapper, null, query, false);
            for (int index = 0; index < values.size(); index++) {
                builder.setValue(index, values.get(index));
            }
            var stream = builder.executeQueryStreamed(Position.class, databaseType);
            builder = null;
            try (stream) {
                return stream.toList();
            }
        } catch (SQLException e) {
            throw new StorageException(e);
        } finally {
            if (builder != null) {
                try {
                    builder.close();
                } catch (SQLException ignored) {
                    // Best effort cleanup.
                }
            }
        }
    }

    private Collection<TripsSummaryReportItem> getFastSummary(
            List<Device> devices, Date from, Date to) throws StorageException {

        if (devices.isEmpty()) {
            return List.of();
        }

        String placeholders = String.join(", ", Collections.nCopies(devices.size(), "?"));
        List<Object> parameters = new ArrayList<>();
        parameters.add(from);
        parameters.add(to);
        devices.forEach(device -> parameters.add(device.getId()));

        String edgeQuery = """
                SELECT p.id, p.deviceId, p.fixTime, p.attributes
                FROM tc_positions p
                JOIN (
                    SELECT deviceId, MIN(fixTime) AS firstFixTime, MAX(fixTime) AS lastFixTime
                    FROM tc_positions
                    WHERE fixTime BETWEEN ? AND ? AND deviceId IN (%s)
                    GROUP BY deviceId
                ) edges ON p.deviceId = edges.deviceId
                    AND (p.fixTime = edges.firstFixTime OR p.fixTime = edges.lastFixTime)
                ORDER BY p.deviceId, p.fixTime, p.id
                """.formatted(placeholders);

        Map<Long, Position> firstPositions = new HashMap<>();
        Map<Long, Position> lastPositions = new HashMap<>();
        for (Position position : queryPositions(edgeQuery, parameters)) {
            firstPositions.putIfAbsent(position.getDeviceId(), position);
            lastPositions.put(position.getDeviceId(), position);
        }

        String eventQuery = """
                SELECT p.id, e.deviceId, p.fixTime, p.attributes, e.type
                FROM tc_events e
                LEFT JOIN tc_positions p ON p.id = e.positionId AND p.deviceId = e.deviceId
                WHERE e.eventTime BETWEEN ? AND ?
                    AND e.type IN ('deviceMoving', 'deviceStopped')
                    AND e.deviceId IN (%s)
                ORDER BY e.deviceId, e.eventTime, e.id
                """.formatted(placeholders);

        Map<Long, List<Position>> eventsByDevice = new HashMap<>();
        for (Position eventPosition : queryPositions(eventQuery, parameters)) {
            eventsByDevice.computeIfAbsent(eventPosition.getDeviceId(), key -> new ArrayList<>())
                    .add(eventPosition);
        }

        var result = new ArrayList<TripsSummaryReportItem>();
        for (Device device : devices) {
            TripsSummaryReportItem summary = new TripsSummaryReportItem();
            summary.setDeviceId(device.getId());
            summary.setDeviceName(device.getName());

            Position startPosition = firstPositions.get(device.getId());
            if (startPosition != null && !startPosition.getBoolean(Position.KEY_MOTION)) {
                startPosition = null;
            }

            boolean ignoreOdometer = new TripsConfig(
                    new AttributeUtil.StorageProvider(config, storage, permissionsService, device))
                    .getIgnoreOdometer();

            int trips = 0;
            double distance = 0;
            for (Position eventPosition : eventsByDevice.getOrDefault(device.getId(), List.of())) {
                if (Event.TYPE_DEVICE_MOVING.equals(eventPosition.getType())) {
                    startPosition = eventPosition.getId() > 0 ? eventPosition : null;
                } else if (startPosition != null) {
                    if (eventPosition.getId() > 0) {
                        trips++;
                        double tripDistance = PositionUtil.calculateDistance(
                                startPosition, eventPosition, !ignoreOdometer);
                        if (Double.isFinite(tripDistance) && tripDistance > 0) {
                            distance += tripDistance;
                        }
                    }
                    startPosition = null;
                }
            }

            Position endPosition = lastPositions.get(device.getId());
            if (startPosition != null && endPosition != null) {
                trips++;
                double tripDistance = PositionUtil.calculateDistance(
                        startPosition, endPosition, !ignoreOdometer);
                if (Double.isFinite(tripDistance) && tripDistance > 0) {
                    distance += tripDistance;
                }
            }

            summary.setTrips(trips);
            summary.setDistance(distance);
            result.add(summary);
        }
        return result;
    }

    private TripsSummaryReportItem getSummary(Device device, Date from, Date to) throws StorageException {
        var trips = reportUtils.detectTripsAndStops(
                device, from, to, TripReportItem.class, false);
        TripsSummaryReportItem summary = new TripsSummaryReportItem();
        summary.setDeviceId(device.getId());
        summary.setDeviceName(device.getName());
        summary.setTrips(trips.size());
        for (TripReportItem trip : trips) {
            if (Double.isFinite(trip.getDistance()) && trip.getDistance() > 0) {
                summary.addDistance(trip.getDistance());
            }
        }
        return summary;
    }

    public void getExcel(OutputStream outputStream,
            long userId, Collection<Long> deviceIds, Collection<Long> groupIds,
            Date from, Date to) throws StorageException, IOException {
        reportUtils.checkPeriodLimit(from, to);

        ArrayList<TripReportItem> result = new ArrayList<>();
        ArrayList<DeviceReportSection> devicesTrips = new ArrayList<>();
        ArrayList<String> sheetNames = new ArrayList<>();
        for (Device device: DeviceUtil.getAccessibleDevices(storage, userId, deviceIds, groupIds)) {
            Collection<TripReportItem> trips = reportUtils.detectTripsAndStops(device, from, to, TripReportItem.class);
            result.addAll(trips);
            DeviceReportSection deviceTrips = new DeviceReportSection();
            deviceTrips.setDeviceName(device.getName());
            sheetNames.add(WorkbookUtil.createSafeSheetName(deviceTrips.getDeviceName()));
            if (device.getGroupId() > 0) {
                Group group = storage.getObject(Group.class, new Request(
                        new Columns.All(), new Condition.Equals("id", device.getGroupId())));
                if (group != null) {
                    deviceTrips.setGroupName(group.getName());
                }
            }
            deviceTrips.setObjects(trips);
            devicesTrips.add(deviceTrips);
        }

        reportUtils.geocodeReport(result);

        File file = Paths.get(config.getString(Keys.TEMPLATES_ROOT), "export", "trips.xlsx").toFile();
        try (InputStream inputStream = new FileInputStream(file)) {
            var context = reportUtils.initializeContext(userId);
            context.putVar("devices", devicesTrips);
            context.putVar("sheetNames", sheetNames);
            context.putVar("from", from);
            context.putVar("to", to);
            reportUtils.processTemplateWithSheets(inputStream, outputStream, context);
        }
    }

}
