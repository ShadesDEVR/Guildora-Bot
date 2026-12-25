# Guildora Bot

Discord bot for Guildora. It creates a webhook for each host, keeps that session post updated, alerts when a system is offline, and moderates the server.

Application id: `1585405480430338101`

Invite it with this link (Manage Webhooks, Ban, Kick, Timeout, Manage Messages, Manage Channels, Send Messages):

https://discord.com/oauth2/authorize?client_id=1585405480430338101&permissions=1100048591894&scope=bot%20applications.commands

In the Discord developer portal, open the bot and turn on the **Server Members Intent** only if you later add member-list features. The commands work without it.

## What it does

- `/session start` creates a webhook named after the host. GSDobie hosting becomes **GSDobie's session**. The post stays in that channel.
- `/session update` edits that same post when the stage, note, or roster changes.
- `/session end` changes the post to **SESSION CONCLUDED REMOVING IN 3**, then deletes it.
- `/system` posts when a system is offline or back online.
- Moderation: `/ban`, `/unban`, `/kick`, `/timeout`, `/warn`, `/warnings`, `/purge`, `/lock`, `/unlock`, `/slowmode`.
- `/guildora` lists the commands.

The website can also call the bot if you set `BOT_HTTP_SECRET`:

- `POST /guildora/session` with `{ "host": "GSDobie", "title": "Training", "stage": "Briefing" }`
- `POST /guildora/alert` with `{ "status": "offline", "name": "Harbor Patrol" }`

Send `Authorization: Bearer <BOT_HTTP_SECRET>`.

## Run it

1. Copy `.env.example` to `.env`.
2. Paste the bot token into `DISCORD_TOKEN`. Do not commit `.env`.
3. Set `CLIENT_ID=1585405480430338101`.
4. Optional: set `GUILD_ID` so slash commands show up on that server immediately.
5. `npm install` then `npm start`.

`GUILD_ID` registers the commands on one server immediately. Leave it blank to register them globally, which can take up to an hour to appear.
