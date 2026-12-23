# Private pilot for two people

Two people, their own phones, one computer at home. Nothing leaves your network, nothing costs money and nothing is published.

## Before you start
- A Windows computer with [Docker Desktop](https://www.docker.com/products/docker-desktop) and [Node.js 24](https://nodejs.org).
- One or two Android phones (Android 7 or newer) in the **same Wi-Fi** as the computer. There is no iPhone version to install yet.
- Read this together first: whoever owns the computer **can read the letters** in its database, and the connection inside your Wi-Fi is **not
  encrypted**. It is a test: don't write anything you couldn't bear to lose or to have read. Both of you should be 13 or older.

## Start
In the project folder, right-click a file and choose *Run with PowerShell*.

| File | What it does | How long |
|---|---|---|
| `BUILD-ANDROID-TEST.ps1` | Makes the app for your phones. Needed once, and after a change of the app or of this computer's address | About 5 minutes, the first time 20 |
| `START-THE-NOTE.ps1` | Starts Docker if needed, starts and checks the server, makes a backup, says what to do on the phones | Under a minute |
| `STOP-THE-NOTE.ps1` | Makes a backup and stops the server. Accounts and letters stay | Seconds |

1. Run `BUILD-ANDROID-TEST.ps1`, then `START-THE-NOTE.ps1`.
2. On each phone open the address that the start script shows. The page says "This phone can reach The Note".
3. Download the test app and install it. Android asks whether the browser may install apps: allow it, and take the permission back afterwards.

For a quick look without a phone: `powershell -ExecutionPolicy Bypass -File START-THE-NOTE.ps1 -Browser`.

## Try these together

| Step | How | What you should see |
|---|---|---|
| **Two accounts** | Each on their own phone: *Create an account*. The email address can be made up; mail never leaves the computer. The code is in the mailbox the start script names, on the computer | Home, with your name |
| **Connect** | One: People → invite → show the code. The other: People → enter the code. The first one then accepts the request | You see each other under People |
| **Send a note** | Write, choose paper and stamp, seal it | "Tucked away". The other phone does **not** buzz; the letter is there when they next open the app |
| **Exchange questions** | Write a question. The other answers, or keeps it for later | The answer appears with the question. You never see whether it was opened |
| **Archive** | On an open letter: put it away. Find it again under Archive, by a word in it, a person or a favourite | Only your own mailbox changes |
| **Stamps** | Send letters on different days. The first new stamp comes with your first day of giving; days need not follow each other | The stamp book; nothing is ever lost |
| **Interruptions** | Turn on flight mode, write and send, close the app, turn flight mode off, open the app | "Waiting to send", then sent once |
| **A new phone** | Settings → sign out (or a second phone), then sign in with the same address and a new code | Letters, favourites, archive, stamps and settings are back. Unsent drafts are not: they live only on the phone they were written on |
| **Blocking** | People → the person → block, later unblock | The blocked person is told nothing |

Things worth telling each other afterwards: Did you miss a letter? Did the silence ever bother you? What would you be sad to lose?

## What needs the same Wi-Fi
| Needs the computer running and the same Wi-Fi | Works anywhere |
|---|---|
| Signing in, connecting, sending, receiving, changing name or settings, deleting the account | Reading and searching letters already on the phone, writing drafts, sealing letters (they wait and go out later) |

So you can write on the train and it goes out when you are home. If you live apart, use the plan in [PRIVATE_BETA.md](PRIVATE_BETA.md).

## If something goes wrong
| You see | Do |
|---|---|
| A phone can't open the address | Same Wi-Fi? Guest networks often separate devices. Turn off a VPN and mobile data on the phone. Windows may ask whether Docker may use the network: allow it |
| "This computer's address changed" | Run `BUILD-ANDROID-TEST.ps1` again and install the new app over the old one. Better: give the computer a fixed address in your router |
| "Another program already uses port …" | Close that program, or restart the computer |
| "Docker Desktop did not become ready" | Open Docker Desktop and read its message |
| No code arrives | Look at the mailbox address on the computer, not on the phone. Codes work for ten minutes |
| "Too many tries" | Wait a few minutes. All devices in your network share this limit |

## What is reachable, and what is not
Only one address is open to your network, and it knows only what the app needs: sign-in, the app's own functions, the policy pages and the
download. The database, the administration of accounts and the mailbox with the codes are closed; the start script checks that every time and
stops if one of them answers. Secrets, and the key that signs the test app, are made on your computer and stay in `.pilot`, which is
never uploaded. Backups older than 7 days are removed at the next start or stop, so a deleted letter does not live on in them.

The **development** server (`supabase start`) is different: every device in your network can reach its database, and its password is public
knowledge. Only made-up people belong there. Stop it with `supabase stop` when you don't develop.

## Backups, updates, starting over
- **Backups** are made at every start and stop, into `backups/the-note-pilot`. They contain your letters: don't share or upload them. How to
  bring one back: [RECOVERY.md](RECOVERY.md).
- **When the server rules change:** new rule files are applied by themselves at the next start, after a backup. If a file that was already
  applied has been edited, the start stops and changes nothing. During a pilot, only add new files to `supabase/migrations`.
- **Reports** are stored, but nobody watches them in a pilot. Talk to each other.
- **Starting over** deletes both accounts and every letter: `node scripts/pilot.mjs erase --yes`. Backups stay until you delete them.
  Then build and install the app again; it installs over the old one.
- **When the pilot is over:** erase it, then delete the folder `backups/the-note-pilot` yourself. It holds your letters, and nothing removes it once
  the server is gone.
