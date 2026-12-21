# Azraq Chat

Apply supabase/migrations/20261221000000_azraq_chat.sql after the existing CRM migrations before deploying the application. Configure the existing Supabase URL, anon key and server-only SUPABASE_SERVICE_ROLE_KEY. The migration preserves previously customer-visible portal messages. Do not put a service key in browser configuration.

Customers can use Portal → Account → Contact Us. Staff with automation permissions open Automations → Azraq Chat. Check that a portal reply appears in the originating account and that an internal note never appears. Messages are polled every six seconds for the team and eight seconds in the portal. The queue shows 200 recent threads and 150 recent messages per thread.

## Workflows and training

Add the Azraq Chat message trigger to a visual workflow. Map {{trigger.name}}, {{trigger.message}}, {{trigger.channel}} and {{trigger.thread_id}} into actions. A CRM contact ID is available for linked customers. Publish after testing. Human takeover disables saved auto replies. Configure any independent workflows accordingly.

Saved replies require an exact match and are off by default. Publishers can edit approved answers and the trainer. AI drafts use the existing OPENAI_API_KEY and optional OPENAI_MODEL. Requesting a draft sends up to six public messages and the trainer context to OpenAI. Private notes are excluded. Staff review and send the result.

## Optional Meta messaging

The server supports one Meta app and one designated workspace per deployment. Use CHAT_WORKSPACE_ID, CHAT_APP_SECRET and CHAT_VERIFY_TOKEN. Subscribe the relevant account to inbound messages using the HTTPS callback /api/chat/meta. Configure the paired variables only for accounts controlled by that workspace.

| Channel | Account | Server token |
| --- | --- | --- |
| Messenger | CHAT_PAGE_ID | CHAT_PAGE_TOKEN |
| Instagram Login | CHAT_INSTAGRAM_ID | CHAT_INSTAGRAM_TOKEN |
| WhatsApp Cloud API | CHAT_PHONE_ID | CHAT_WHATSAPP_TOKEN |

Verify app review, messaging permissions, business account subscriptions and provider policy before enabling automation. Test inbound and outbound delivery on each channel. The UI indicates configuration only. Standard replies are limited to the 24-hour window. Attachments display a type marker. No bulk messaging or comment replies are sent. Use the CRM bookings and campaigns modules separately.
