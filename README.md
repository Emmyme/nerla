<div align="center">
  <img src="branding/cat-logo.png" alt="" width="96">
  <h1>Nerla</h1>
  <p><strong>Add a bit of whimsy to your workday</strong></p>
  <p>Project management, calendar, chats and calls, papers and boards, files and time tracking in one app, with an AI teammate, on your own server.</p>

[![Latest release](https://img.shields.io/github/v/release/Emmyme/nerla?label=release)](https://github.com/Emmyme/nerla/releases/latest)
[![CI](https://github.com/Emmyme/nerla/actions/workflows/ci.yml/badge.svg)](https://github.com/Emmyme/nerla/actions/workflows/ci.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-blue)](LICENSE)

[Setup](SETUP.md) · [Desktop app](#the-desktop-app) · [Discussions](https://github.com/Emmyme/nerla/discussions) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

</div>

![Nerla's home page with the user's tasks on a board and today's calendar](.github/assets/home.png)

## Why Nerla

- **Everything in one place.** Project management, a calendar, chat and video calls, papers and boards, files and time tracking share one app and one search. Press `Ctrl K` anywhere to jump to a task, a project, a file or a teammate.
- **Yours, on your own server.** Nerla runs in Docker on one Linux server you control. It has no telemetry, no analytics and no error reporting.
- **An AI teammate that asks first.** Bring any model you like. It acts as you, sees only what you can see, and waits for your Allow before changing what others see.
- **A bit of whimsy.** Work should be (hopefully) a little more fun.

## Features

<table>
  <tr>
    <td width="50%">
      <img src=".github/assets/project-board.png" alt="A project board with tasks in To do, In progress and Done"><br>
      <strong>Project management.</strong> Shared projects with their own board, chat and files. Tasks get a short number such as <code>WEB-12</code>, a status, a priority, an assignee and a due date.
    </td>
    <td width="50%">
      <img src=".github/assets/calendar.png" alt="The calendar in week view"><br>
      <strong>Calendar.</strong> Events, repeating series, guests, out of office and working hours. Team view shows everyone's calendars side by side.
    </td>
  </tr>
  <tr>
    <td>
      <img src=".github/assets/chat.png" alt="A group chat with replies and reactions"><br>
      <strong>Chat and calls.</strong> Direct messages, group chats and a chat per project, with replies, reactions and mentions. Video calls with screen sharing, and guests from outside let in through a lobby.
    </td>
    <td>
      <img src=".github/assets/paper.png" alt="A paper being edited"><br>
      <strong>Papers.</strong> Documents written live together, with headings, checklists, tables and comments.
    </td>
  </tr>
  <tr>
    <td>
      <img src=".github/assets/board.png" alt="A whiteboard mapping a booking journey"><br>
      <strong>Boards.</strong> Whiteboards to sketch, plan and map ideas together, kept in the same folders as your files.
    </td>
    <td>
      <img src=".github/assets/files.png" alt="A project's files with a paper, a board and uploads"><br>
      <strong>Files.</strong> Folders, uploads and previews, shared with teammates or through an outside link that can have a password. Anything deleted waits in Trash for 30 days.
    </td>
  </tr>
  <tr>
    <td>
      <img src=".github/assets/time.png" alt="The time tracking week view"><br>
      <strong>Time tracking.</strong> Timers or hand-logged time. The week view suggests entries from your meetings and tasks, and reports export to CSV.
    </td>
    <td>
      <img src=".github/assets/home-phone.png" alt="Home on a phone" width="48%">
      <img src=".github/assets/chat-phone.png" alt="Chat on a phone" width="48%"><br>
      <strong>On a phone.</strong> Works in a phone's browser with a layout made for small screens.
    </td>
  </tr>
  <tr>
    <td>
      <img src=".github/assets/command-menu.png" alt="The command menu finding a sprint"><br>
      <strong>Search and jump.</strong> Press <code>Ctrl K</code> anywhere to find a task, a project, a file or a teammate.
    </td>
    <td>
      <img src=".github/assets/home-chat-widget.png" alt="A chat open in a small window over the home page"><br>
      <strong>Chat from anywhere.</strong> Open a conversation in a small window and keep working on the page behind it.
    </td>
  </tr>
</table>

![Sharing a file through a link with a password, then opening it signed out to see its preview](.github/assets/share-demo.webp)

## The AI teammate

The AI teammate has its own chat, where you can ask what is on your plate, plan a meeting or tidy up a project. Mention it in a group chat, a task's comments or a paper's comments, and it answers there. Outside agents, such as Claude Desktop or a script in your editor, connect over MCP with a personal access token.

![The AI teammate asking for Allow before it books a meeting, and the meeting in the calendar once allowed](.github/assets/ai-demo.webp)

- **It acts as you.** The AI and your agents can only do what you could do by clicking through the app, and never see more than you can.
- **It asks before changing what others can see.** Once it has read something someone else wrote, any change other people would see waits for your Allow, so text planted in a message can't act through it.
- **In a shared chat, it only uses what everyone there can see.** When it needs your own tasks or calendar, it asks first and shows you the answer before anyone else sees it.
- **You set how careful it is.** An admin picks a level for the workspace, from "before every change" to "only before sensitive actions". You can choose a stricter one for yourself, never a looser one.
- **An admin can switch it off at once.** The AI teammate and MCP access each have their own switch.

Nerla brings no model of its own. An admin connects any model that speaks the OpenAI chat completions API with tool calling, such as Ollama or LM Studio on your own hardware, or a hosted service such as OpenRouter.

## Private by design

Your tasks, messages, files and calls stay on your server. Fonts, scripts and images are served from it too. The install is secure by default: HTTPS with a free certificate, strong secrets made for you, a firewall, rate limits, and a database that is never reachable from the internet.

These are the only outside contacts Nerla makes by itself:

| Who | When | What they see |
| --- | --- | --- |
| Let's Encrypt | Issuing the HTTPS certificate | Your domain |
| An IP lookup service | Once, during setup | The server's address |
| A public STUN server | When calls connect | The server's address |
| The Git repository and image registry | Installing and updating | The server's address |
| GitHub releases | The desktop app checks for an update | The computer's address |

Everything else goes only to services you set up yourself: your mail server, your file storage and your AI model. [SETUP.md](SETUP.md#nerla-sends-nothing-home) has the details.

## Getting started

On a Linux server with a domain pointing at it:

```bash
curl -fsSL https://get.docker.com | sh
git clone https://github.com/Emmyme/nerla.git nerla && cd nerla
sudo ./setup.sh
```

Then open your domain in a browser and create the first account, which becomes the admin. [SETUP.md](SETUP.md) covers what you need, configuration, email, file storage, updates, backups and troubleshooting.

### The desktop app

Download the installer from the [latest release](https://github.com/Emmyme/nerla/releases/latest), open it, and enter your server's address, such as `https://nerla.example.com`. It has native notifications, calls open in a window of their own, and it keeps itself up to date with updates signed by Nerla's release key.

| System | Download |
| --- | --- |
| Windows | The `.exe` or `.msi` installer |
| macOS | The `.dmg` for Apple silicon or Intel |
| Linux | The `.AppImage`, which updates itself, or the `.deb` or `.rpm` package |

<details>
<summary>The first time you open it</summary>

The installers aren't signed with a paid Apple or Microsoft certificate, so the first time you open the app, your computer asks if you trust it. You only do this once, and updates install without asking again.

- **macOS:** macOS says it can't check the app. Open **System Settings**, then **Privacy & Security**, scroll down and press **Open Anyway** next to Nerla.
- **Windows:** a blue window says "Windows protected your PC". Press **More info**, then **Run anyway**.
- **Linux:** with the `.deb` or `.rpm` package, install each new release from the releases page yourself.

</details>

## Community and docs

- [Discussions](https://github.com/Emmyme/nerla/discussions): questions, ideas and showing your setup
- [SETUP.md](SETUP.md): installing and running Nerla
- [CONTRIBUTING.md](CONTRIBUTING.md): working on Nerla's code
- [SECURITY.md](SECURITY.md): reporting a vulnerability and checking a release's signature
- [LICENSE](LICENSE): Nerla is MIT licensed
