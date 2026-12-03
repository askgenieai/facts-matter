# Email bank

Plain-text notices the Recruiter and War Room drip can fire.

First line of each file is `SUBJECT:`. Body uses `{{name}}` `{{address}}` `{{entity}}` `{{folder}}` `{{site}}` `{{unsub}}` `{{unsub_url}}`. Every template carries a clickable `{{unsub_url}}` (CAN-SPAM / SendGrid).

| File | Use |
|---|---|
| `homeowner_first_contact.txt` | First public-records notice to a household email |
| `homeowner_followup.txt` | One follow-up, then cold |
| `entity_warning.txt` | Named entity on a recorded chain |
| `entity_escalation.txt` | Entity follow-up |
| `entity_day1.txt` | Entity pressure day 1 — come look |
| `entity_day7.txt` | Entity pressure day 7 — still no response |
| `entity_day14.txt` | Entity pressure day 14 — regulators notified |
| `regulator_tip.txt` | Published agency / press inbox tip |
| `media_tip.txt` | Press desk |
| `attorney_referral.txt` | Counsel packet |

Send path: `scripts/colony/mailer.py` → existing Twilio Email API on the Twilio Email account (`TWILIO_API_KEY` / `TWILIO_API_SECRET`). Recruiter still requires `FACTS_MATTER_COLONY_SEND=1`. Do not invent recipients. Do not create Gmail accounts for sender rotation — verify `@factsmatterproject.org` addresses inside Twilio Email after domain auth.
