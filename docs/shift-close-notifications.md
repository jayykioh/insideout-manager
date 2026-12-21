# Shift close notifications

Closing a shift creates one durable `shifts` delivery job in the same transaction as the `open` → `submitted` transition. Approval, attendance changes and retries do not create another closing notification.

- Active admins receive the employee name, order count, completed sales, expected cash, counted cash, difference and a shortened reconciliation note. The notification opens `/admin/attendance`.
- Active staff receive only the employee name and a friendly thank-you message opening `/shift`. Their payload is built separately, without copying the admin payload or its note.
- The employee closing their own shift gets the same friendly message locally. Their subscriptions are excluded from the remote fan-out to prevent duplicate notifications.
- Collaborators and inactive or unrecognized profiles do not receive staff shift notifications.

The Edge Function reads the committed shift and resolves recipient roles from active shop memberships. Only `service_role` can execute `shift_close_notification_details`; the SQL aggregation avoids API row limits. Existing authenticated webhooks, durable retries and per-device delivery receipts remain in use.

Validation covers recipient payloads, local notifications, database permissions, failed closes, one-job delivery and approval deduplication. Hosted database checks run inside a rolled-back transaction, without sending test notifications to real devices. Physical OS notification display is not covered by these checks.
