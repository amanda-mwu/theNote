# Private pilot for two people

Two invited adults, their own phones, one computer at home. Nothing leaves your network, nothing costs money and nothing is published.
For two people on different networks there is a plan with a hosted server: [PRIVATE_BETA.md](PRIVATE_BETA.md).

## Before you start
- A Windows computer with [Docker Desktop](https://www.docker.com/products/docker-desktop), [Node.js 24](https://nodejs.org) and [Git](https://git-scm.com).
- One or two Android phones (Android 7 or newer, 64-bit; a few old or very cheap ones are not and refuse the app) in the **same Wi-Fi** as the computer. There is no iPhone version to install yet.
  On Android 7, 9 and 10 the app allows no screenshots or screen recording, so that the picture the app switcher keeps is blank.
  The cover has gaps: on Android 10, and probably 9, a letter can still be read while your finger is swiping; in split screen the switcher can show it; on Android 13 to 16
  the keyboard's suggestions can stay visible. All of this was tried on virtual phones only, so don't rely on it when someone is looking at your phone.
- The project's folder inside your own user folder (`C:\Users\<you>\…`), where other accounts of this computer can't look.
- Read this together first: **the computer controls the mailbox in which the sign-in codes of both of you arrive. Whoever runs it can sign in as either of you**, and
  can read every letter. So can anybody who uses the same Windows account, an administrator of the computer, and whoever gets hold of the disk (unless it is encrypted with BitLocker) or of
  the backups together with their key. The connection is encrypted, but the letters are **not end-to-end encrypted**. This is a test and **not a place for sensitive letters**. Don't write anything you
  couldn't bear to lose or to have read.

## Start
In the project folder, right-click a file and choose *Run with PowerShell*.

| File | What it does | How long |
|---|---|---|
| `BUILD-ANDROID-TEST.ps1` | Makes the app for your phones. Needed once, and after a change of the app or of this computer's address | About 5 minutes, the first time 20 |
| `START-THE-NOTE.ps1` | Starts Docker if needed, starts and checks the server, makes a backup, asks whom to invite, says what to do next | About a minute |
| `STOP-THE-NOTE.ps1` | Makes a backup, stops the server and checks that its ports are closed. Accounts and letters stay | Seconds |

1. Run `BUILD-ANDROID-TEST.ps1`, then `START-THE-NOTE.ps1`.
2. The start script asks for the two email addresses. Only invited addresses can open an account, one each, and only for adults. The addresses can be made
   up, because mail never leaves the computer. Later: `node scripts/pilot.mjs invite name@example.com`, or `withdraw` for an invitation nobody has used.
   Of an invited address the server keeps only a keyed hash, until the invitation is used or withdrawn.
3. Put the app on each phone **by cable:** connect the phone, choose *File transfer* on it, copy `.pilot\the-note-pilot\www\the-note.apk` into its *Download*
   folder and open it there. Android asks whether the file app may install apps: allow it, and take that back afterwards.
4. Once: save a copy of the key for the backups away from this computer. See "Backups" below.

**Only if a cable is impossible:** `powershell -ExecutionPolicy Bypass -File START-THE-NOTE.ps1 -Install` offers the app in your Wi-Fi for 30 minutes, at the address
it shows. This download is **not encrypted**, because a phone without the app has no way to check your server: somebody who actively attacks your Wi-Fi in that half
hour could hand you a false app. Never do it in a Wi-Fi you share with people you don't know. Over an installed app, Android refuses one that isn't yours.

**Never install an app that the information pages offer** (terms, privacy, help; the address ending in `:55422`). They aren't encrypted either, and the real ones
never offer one.

For a quick look without a phone: `powershell -ExecutionPolicy Bypass -File START-THE-NOTE.ps1 -Browser`, then `http://localhost:8090`. Only this address works; the server
refuses the page from any other port, and the app would then say that you are offline.

## Try these together

| Step | How | What you should see |
|---|---|---|
| **Two accounts** | Each on their own phone: *Create an account* with the invited address. The code is in the mailbox the start script names, on the computer | The page Notes, with a greeting and your name |
| **Connect** | One: People → invite → show the code. The other: People → enter the code. The first one then accepts the request | You see each other under People |
| **Send a note** | Write, choose paper, envelope and seal, send it. The stamp comes by itself | "Tucked away". The other phone does **not** buzz; the letter is there when they next open the app. A mailbox on their home screen may show it earlier |
| **Exchange questions** | Write a question. The other finds it under Questions, and answers it or keeps it for later | A small dot on Questions and on "Answered"; there the answer waits as a sealed envelope with your question on it. Once opened, question and answer stay together. You never see whether yours was opened |
| **Archive and search** | On an open letter: put it away. The Archive opens on what was put away; *All correspondence* there holds everything. Search by a word, a person or a favourite | Only your own mailbox changes |
| **Synchronisation** | Turn on flight mode, write and send, close the app, turn flight mode off, open the app | "Waiting to send", then sent once |
| **Stop and start again** | `STOP-THE-NOTE.ps1`, write a letter on a phone, `START-THE-NOTE.ps1`, open the app | The old letters are there, the new one goes out |
| **Blocking** | People → the person → block, later unblock | The blocked person is told nothing |

### The mailbox on the home screen
Only in an app made from a version that has it. It shows whether something unopened waits; so does it to anybody who sees your home screen.
1. Settings › Personalize › *Mailbox for your home screen*: choose a color, then *Put it on my home screen*. Android asks; agree. The small mailbox appears.
2. No such button, or you want the wide one with Notes, Questions and Write: hold an empty spot on the home screen, choose *Widgets* and look for The Note. Hold a mailbox to change its size or remove it.
3. Let the other person send you a note and open the app: the flag goes up. Open the note: it goes down.

With the app closed it looks about every 4 hours, only at home and while the computer is on, and Android may take longer. It never buzzes. If it seems old, open the app.
On an iPhone, once there is a version to install: hold an empty spot, *Edit*, *Add Widget*, look for The Note. There, too, it looks about every 4 hours with the app closed; iOS decides when exactly, and it may take longer.

Things worth telling each other afterwards: Did you miss a letter? Did the silence ever bother you? What would you be sad to lose?

## What happens when …

| | On the phones | What to do |
|---|---|---|
| **The computer is off or asleep** | Letters already on the phone can be read and searched. Drafts can be written, and sealed letters wait. Signing in, connecting, receiving and changes to the account need the server. The mailbox on the home screen keeps its last picture | Turn it on. After sleep the server goes on by itself. After a restart it stays off until you run `START-THE-NOTE.ps1`; so it never opens in another network without its checks |
| **A phone leaves the Wi-Fi** | The same as above, for that phone only | Nothing. You can write on the train; it goes out when the app is opened at home |
| **A phone loses its connection** while sending | The letter waits and is sent again later. The server recognises it, so it arrives once | Nothing |
| **The computer's address changes** (new router, other Wi-Fi) | The app looks for the old address and works as if the computer were off. Nothing is lost | `START-THE-NOTE.ps1` says so and renews the server's certificate. Run `BUILD-ANDROID-TEST.ps1` and install the app over the old one. To avoid it, give the computer a fixed address in your router |
| **A phone is replaced** or the app was deleted | Install the app, sign in with the same address and a new code: letters, favourites, archive and settings are back. Drafts and letters still waiting are not; they live only on the phone they were written on | Before you give a phone away: open the app at home so that waiting letters go out, then sign out |

The address is part of the app and of what the app checks, so that no other computer can pose as yours. That is why a new address needs a new app.

**An option for two places:** a private network such as Tailscale gives the computer an address from 100.64 to 100.127 that both phones reach from anywhere. The
owner would have to open an account there and install its app on the computer and on both phones. Then run the build and the start script with it, for example
`powershell -ExecutionPolicy Bypass -File BUILD-ANDROID-TEST.ps1 -Address 100.101.102.103`. The scripts accept such an address, but nobody has tried it yet. The
computer still has to be on.

## If something goes wrong
| You see | Do |
|---|---|
| The app or the download can't reach the server | Same Wi-Fi? Guest networks often separate devices. Turn off a VPN and mobile data on the phone. Windows may ask whether Docker may use the network: allow it. Test: `http://`, the computer's address and `:55422` in the phone's browser shows The Note's public pages |
| The app connected before and now doesn't | Run `START-THE-NOTE.ps1`; it says whether the app must be made again. Check the date on the phone. The server's certificate lasts 90 days and is renewed by the start script, so start it at least once a month |
| "Another program already uses port …" | Close that program, or restart the computer |
| "Docker Desktop did not become ready" | Open Docker Desktop and read its message |
| "Stopped for safety" | A check failed and the server was stopped again. Don't work around it; the message names the reason |
| "The certificate the app trusts does not fit today's date" | Usually the clock of the computer is wrong: set it and start again. If the date is right, the files `ca.key` and `ca.crt` in `.pilot\the-note-pilot` are damaged, one is missing, or they are over after years. Only then move both to another folder, start again, make the app again and install it over the old one |
| No code arrives | Run `node scripts/pilot.mjs status` first: the app can't tell you when the sign-in service is down, because it gets the same answer at once for every address. The status notices it and stops the server; then start it again. Otherwise look at the mailbox address on the computer, not on the phone. Codes work for ten minutes. If there is none: the address is not invited, its invitation is used up, or the person said they are not an adult. The app doesn't say so, because then a stranger could find out who is invited |
| "Too many tries" | Wait a few minutes. All devices in your network share this limit. "The server is busy" from the scripts means the same; the server goes on |

### Reporting a problem
Write down, without any text of a letter, code or address: the phone and its Android version; what you did, step by step; what you saw and what you expected; how often it
happens; and which app it was: `Get-FileHash .pilot\the-note-pilot\www\the-note.apk` on the computer, as long as that is the file you installed.

- A problem is repeated first and corrected afterwards, each under its own number.
- Lost letters, anything that shows a letter or tells what somebody did, and an app that doesn't start are handled at once, each alone. Everything else is collected into one new version.
- A correction is tried on the affected Android version and the ones next to it; all versions once, before a release.

## What is reachable, and what is not

| Port | Who reaches it | What is there |
|---|---|---|
| 55421 | Your network and this computer, only encrypted (TLS 1.2 or newer) | Sign-in and the app's own functions |
| 55422 | Your network, not encrypted | The terms, privacy and help pages, the same for everyone. The app opens them in the browser, which doesn't know your certificate |
| 55423 | Your network, not encrypted, half an hour after `-Install` | The app file |
| 55424 | This computer only, and no web page that is open on it | The mailbox with the sign-in codes |

"Your network" means only the address this computer has at home: Docker opens these ports nowhere else. The database and the administration
of accounts have no port. Each start checks all of this from outside: that plain HTTP, old encryption and a foreign certificate are refused, that nobody uninvited
can sign up, and that no other port is open. If a check fails, the server stops.

Your pilot has its own certificate authority. The app trusts this one and no other, and never speaks without encryption. All keys are made on your
computer and stay in `.pilot`, which is never uploaded. Stop the server before you take
the computer to another network: one there may use the same address as yours.

The **development** server (`supabase start`) is different: every device in your network can reach its database, and its password is public
knowledge. Only made-up people belong there. Stop it with `supabase stop` when you don't develop.

## Backups, updates, starting over
- **Backups** are made and encrypted at every start and stop, into `backups/the-note-pilot`; those older than 7 days are removed then, so a deleted letter does
  not live on in them. Start and status warn you when something is wrong with them. Details, and how to bring one back: [RECOVERY.md](RECOVERY.md).
  - Do once: `node scripts/auto-backup.mjs key save E:\the-note-key.txt` (a USB stick). Without this copy no backup can be opened when the computer is lost.
  - Better: `node scripts/auto-backup.mjs schedule on` makes one every day the server runs, `… offsite "F:\Backups"` also copies them to another disk.
- **A pilot from before the encryption** changes over at its next start. Accounts and letters stay; make the app again.
  On a phone that had a test app from before 24 December 2026: open it once at home so that waiting letters go out, delete it, then install the new one. Android may
  have kept a copy of your email address outside the encrypted database of the old app; only deleting it removes that for certain.
- **When the server rules change:** new rule files are applied by themselves at the next start, after a backup. If a file that was already
  applied has been edited, or a new one belongs before one that was applied, the start stops and changes nothing. During a pilot, only add new files at
  the end of `supabase/migrations`.
- **After a new version of this project, bring server and phones up to date together:** `START-THE-NOTE.ps1`, `BUILD-ANDROID-TEST.ps1`, then install the app over the old
  one on both phones. An app built before `45ba746` (24 December 2026) does not fit the server that no longer collects stamps.
- **Daily clean-up:** while the server runs, it removes at each start, and then once a day, what [DATABASE.md](DATABASE.md) keeps for a time only.
- **Size:** `node scripts/pilot.mjs usage` shows how full the database is.
- **Reports** are stored, but nobody watches them in a pilot. Talk to each other.
- **Starting over** deletes both accounts and every letter: `node scripts/pilot.mjs erase --yes`. The backups and their key stay.
  Then build and install the app again; it installs over the old one.
- **When the pilot is over:** `node scripts/auto-backup.mjs schedule off`, erase it, then delete `backups/the-note-pilot`, `.pilot/the-note-pilot`, the copies on
  other disks and every copy of the key yourself. Without the key, a forgotten backup can't be read by anybody.
