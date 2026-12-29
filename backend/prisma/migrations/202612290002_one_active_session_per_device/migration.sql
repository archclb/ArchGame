-- A device may have at most one active session, including concurrent requests.
CREATE UNIQUE INDEX "Session_one_active_per_device"
ON "Session" ("deviceId")
WHERE "status" = 'ACTIVE';
