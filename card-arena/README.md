# ENCORE — Music Card Arena (Beta 0.0.4)

A Java 17+ web application with HTML, CSS, and vanilla JavaScript. No Maven, Gradle, Node.js, or external Java libraries are required.

## Run on Android (Termux)

1. Extract the ZIP.
2. Install Java and unzip in Termux:
   ```bash
   pkg update
   pkg install openjdk-21 unzip
   termux-setup-storage
   ```
3. Open the extracted project folder. Example:
   ```bash
   cd ~/storage/downloads/card-arena
   ```
4. Start the server:
   ```bash
   bash run.sh
   ```
5. Open `http://127.0.0.1:8080` in Android browser.

## Run on Windows

1. Extract the ZIP.
2. Install JDK 17 or newer and make sure `java` and `javac` are in PATH.
3. Double-click `run.bat`.
4. Open `http://localhost:8080`.

## Run on Linux / macOS

```bash
bash run.sh
```

Then open `http://localhost:8080`.

## Included in Beta 0.0.4

- Account settings menu with server-persisted profile bio and profile image.
- Encore Points wallet and server-side idempotent CPU battle rewards (+30 win / +10 loss).
- PvP lobby infrastructure: create/join code, search queue/cancel, 10-card minimum, owned-card stake selection, ready state, and chat updates. **PvP battle execution, stake settlement, and PvP reward settlement are not yet implemented.**

- Persistent server-side player accounts stored in `data/store.json`.
- Passwords are stored as PBKDF2-HMAC-SHA256 hashes with individual salts, not plaintext.
- Persistent 30-day HttpOnly login session cookie.
- Every new player receives 5 starter cards and 500 Encore Coins.
- 31 performers × 6 tiers = **186 card variants** (SR, S, A, B, C, D).
- Roster: 10 J-pop performers (Lilas Ikuta, TOMOO, Ado, Mosawo, Minami, Suzuka, Mizyu, Rin, Kanon, Yuika) and 21 K-pop performers (ILLIT, BABYMONSTER, and TWICE members).
- Each card variant has independent stats (Vocal, Dance, Stage, Style, Charisma), a passive, story, tier artwork, and an individual song path.
- Deck Edit (5 unique owned cards), Deck Storage, card preview, and animated Gacha Deck reveal.
- Custom in-app dropdown menus, including on Android, instead of platform-native select popups.
- Separate battle page with synchronized two-card flips, round scoring, a winner spotlight zoom, a defeated-card fall animation, and synthesized sound effects with a mute control.
- Lobby music shuffles through supported audio files found in the music folders. Desktop and mobile playback controls are available in the top bar.
- Mobile sidebar shows the player profile image and settings gear; profile bio and avatar are saved server-side.
- Encore Points are awarded automatically after CPU matches: +30 win / +10 loss.
- PvP matchmaking foundations: create/join room, search queue/cancel, 10-card eligibility, card stake selection, ready state, and room chat polling. PvP room battle resolution and automatic stake transfer are not yet wired into the battle engine in this build.
- Admin Control Room: server-side admin authorization, card-art and cover-track uploads, player list, password-change control, and player Encore Coin/card add-revoke transactions.
- Gacha pity progression is stored per account: guaranteed A at the 10th draw, S at the 20th, and SR at the 30th; the SR probability ramps sharply during draws 26–30. The progression is intentionally not displayed in the player UI.
- Gacha summon view now scrolls into view and includes a skip-animation control. Artwork metadata displays a clean filename label rather than the asset directory path (extension and folders are hidden; card ID prefixes/tier suffixes are cleaned for the existing catalog naming scheme).
- CPU decks are guaranteed to include at least one S/SR card.

## Admin access

Default first-run admin:

- Username: `Mizakuni`
- Password: `Cupang212`

The default password is verified against a PBKDF2 hash in Java; it is not written in the frontend. Open **Admin Tools** after logging in as the admin. Direct requests for `/admin.html`, its scripts, and admin APIs are rejected unless the server session belongs to an admin account.

**Security:** change the default password from Admin Tools before exposing the server to the internet or sharing it with other people. Admin password can also be set before first run with environment variable `ENCORE_ADMIN_PASSWORD` (only when `data/store.json` does not yet exist). Do not publish `data/store.json`; it contains password hashes and active session hashes.

## Admin Encore Coin transactions

In **Admin Tools → Manage Encore Coins**, select a registered player, enter an integer amount, choose **Add Coins** or **Revoke Coins**, and confirm. The server validates the admin session, player account, amount, available balance, and maximum balance before saving the change. Administrator accounts are excluded from player-wallet adjustments.

## Card artwork folders

Every performer and tier has a dedicated image directory:

```text
web/assets/cards/
  Jpop/
    SR/
    S/
    A/
    B/
    C/
    D/
  Kpop/
    SR/
    S/
    A/
    B/
    C/
    D/
```

There are 186 SVG placeholder designs. Replace the artwork through **Admin Tools** (recommended) or place an image with the exact card ID and one of these extensions: `.png`, `.webp`, `.jpg`, `.jpeg`. Example:

`web/assets/cards/Kpop/A/kpop-wonhee-a.png`

The image should be portrait 3:4. The placeholder SVG remains available as a fallback.

## Cover-track folders

Music folders follow the same category and tier structure:

```text
web/assets/music/
  Jpop/SR/ ... Jpop/D/
  Kpop/SR/ ... Kpop/D/
```

Use the exact card ID as the base filename. Supported extensions: `.mp3`, `.ogg`, `.m4a`, `.wav`, `.flac`.

Example for Wonhee Tier A:

`web/assets/music/Kpop/A/kpop-wonhee-a.mp3`

You can also upload a card's track from Admin Tools. The lobby randomly plays from all audio files it finds. After a round, the winning card's track is played if the corresponding file exists. No commercial audio is included in this project; add only audio you have permission to use.

## Data and backup

- Player account, collection, deck, wallet, and sessions are stored in `data/store.json` on the server device.
- Back up the `data` folder before moving or updating the project.
- Do not delete `data/store.json` unless you intentionally want to reset all accounts and collections.

## Match behavior

CPU matches use five card rounds. PvP room creation, matchmaking, stake selection, readiness, and chat are available as lobby infrastructure; live PvP battle execution and stake settlement remain pending. Round stats rotate in this order: Vocal, Dance, Stage, Style, Charisma. Each round winner earns one point; a tie awards no point. Each card passive is evaluated when its corresponding condition is met.

## Notes

- Card stories, stats, and passives are original fictional game data for this fan-made concept, not factual biographies or official endorsements.
- The card portraits are placeholder illustrations. Add your own licensed/authorized artwork.
- Browser audio may require the player to tap Play or Reveal once due to mobile autoplay restrictions.
- PvP lobby foundations are included; live PvP battle and card-stake settlement are still pending.
