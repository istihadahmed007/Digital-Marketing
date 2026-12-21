# LazyChat follow-up

In Automations, select **Set up LazyChat**. The new draft contains an incoming webhook and a high-priority CRM task due today. Edit the task, save, and use **Test Run** to check the saved graph with a sample message. Publishing enables delivery. Pausing disables it.

## Connect a sender

This is an inbound webhook contract for this CRM. Verify that your LazyChat plan supports sending custom HTTP requests with headers and field mapping. Otherwise, use an authorized relay that can read LazyChat events. The CRM does not sign into LazyChat, send replies, subscribe to conversations or grant marketing consent.

1. Open **LazyChat setup** in the builder on the public HTTPS deployment. Copy the URL and, with publishing permission, copy the token into the sender's secret storage.
2. Forward only new inbound customer messages. Use POST, content type application/json, and the x-nexus-token header. Never put the token in the URL or in the event body.
3. Map one message to the example below. Keep event_id unique per message and stable across retries. Both IDs must be 1–100 ASCII letters, digits or characters from _ . : ~ - . The message must contain 1–4000 characters. Name and channel are optional.
4. With a test conversation, verify the execution and check Tasks for the conversation reference. The CRM retains the message in execution data. Only forward data appropriate for the workspace.
5. On HTTP 401 check the token, on 403 check publication, and on 422 check the mapping. For an execution failure, inspect Executions before retrying. Do not change the event ID to bypass deduplication.

```json
{
  "event_id": "msg-1042",
  "conversation_id": "chat-89",
  "name": "Nadia Rahman",
  "channel": "Messenger",
  "message": "Do you have a package for Kuala Lumpur?"
}
```

In later nodes use `{{trigger.body.message}}`, `{{trigger.body.conversation_id}}`, `{{trigger.body.name}}` and `{{trigger.body.channel}}`. The node ignores extra payload fields, including workspace and CRM contact identifiers.
