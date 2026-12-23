# Guildora Bot

Discord bot for Guildora. It creates a webhook for each host, keeps that session post updated, alerts when a system is offline, and moderates the server.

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

1. Create an application at https://discord.com/developers/applications and add a bot.
2. Invite it with Manage Webhooks, Ban Members, Kick Members, Moderate Members, Manage Messages, Manage Channels, and Send Messages. Put its role above members it should punish.
3. Turn on the Server Members intent.
4. Copy `.env.example` to `.env` and fill it in.
5. `npm install` then `npm start`.

`GUILD_ID` registers the commands on one server immediately. Leave it blank to register them globally.
