<p align="center"><img src="assets/icon.png" width="96" alt="Chromium icon"></p>

<h1 align="center">WebOS Chromium</h1>

<p align="center"><b>Chromium Browser</b>: Chromium with the full Chrome interface, running natively on LG webOS TVs.<br>
GPU drawing and hardware video. No root needed.<br>
<b>Runs on webOS 4.4 and newer.</b></p>

---

## What it is

A normal desktop Chromium 151, built for the TV and running as an ordinary webOS app. You get tabs, the address
bar, the 3-dot menu, bookmarks, history, downloads, settings, and extensions from the Chrome Web Store.

- Pages and the browser are drawn on the TV's GPU. A few older TVs whose graphics driver fails the start-up check
  draw in software instead.
- Video on any site goes to the TV's hardware decoder, up to 1080p60 (on webOS 4: H.264 up to 1080p30). On our test
  TV, YouTube AV1 1080p60 played with no dropped frames.
- The window is 1920x1080 with the interface at 1.5x, so text is sharp and big enough for the sofa.
- The remote's arrows, OK and Back work everywhere, the Magic Remote pointer works as a mouse, and typing uses LG's
  on-screen keyboard.
- Bookmarks, logins and settings are kept on the TV's flash and survive reboots.

## How it runs

There's no emulation, no extra display server and no Linux userland in a container. The browser is built for the
TV's 32-bit ARM processor and links against the TV's own libraries. Its window is a normal app window on LG's
compositor, it draws with the TV's OpenGL ES driver, and video goes to LG's NDL DirectMedia, the same decoder library
LG's own apps use.

The only helper is a small launcher, `bin/run`, written in C. webOS lets only an app's main program use the TV's
media services, so the launcher starts Chromium and holds that connection. Chromium hands it the compressed video,
and the launcher passes it to the decoder unchanged.

## TV Tools

The browser comes with TV Tools, an extension made for the TV. Its button is pinned to the toolbar: press it for
quick settings, or open All settings for the full page. Everything can be changed or turned off.

TV Tools changes pages: on every site it answers the site's video checks (MediaSource, `canPlayType`,
`mediaCapabilities`) and removes streams above your limit from HLS and DASH playlists, which means it wraps `fetch`
and `XMLHttpRequest`. In TV mode it sends the webOS TV user agent and hides `navigator.userAgentData`. It keeps its
settings for each site in that site's localStorage, under the key `__tvtools_cfg`. If a site misbehaves, turn TV
Tools off for that site from its toolbar button to see whether it's the cause.

| Setting | Options | What it does |
|---|---|---|
| Lite mode | Auto (default), Off, On | Lighter pages: no animations, images and frames load when you scroll to them, muted videos don't start by themselves, and JavaScript uses less memory but runs slower (about 25% in Speedometer). Auto turns it on only when the TV had less than 200 MB free when the browser opened. The JavaScript part changes the next time the browser opens. |
| Website version | TV (default), Desktop, Custom | TV asks sites for their TV layout (YouTube opens its TV interface, made for the remote). Desktop asks for normal pages. Custom sends a user agent you type in. |
| Per-site version | TV or desktop for the current site | Keeps one site on its desktop version. A site that shows a Cloudflare check switches to desktop by itself. |
| Maximum video resolution | Auto, 4K, 1080p, 720p, 480p, 360p | Limits video quality on every site, not only YouTube. 4K is opt-in and can stutter when a video starts. |
| Maximum frame rate | Auto, 60 fps, 30 fps | Skips streams above that frame rate. |
| Video codec | Auto, H.264 only | H.264 only is the safest choice if a video won't play. |
| Per-site video limits | On or off for the current site | Lets a site make its own choice. |
| Unload background tabs | Auto (default), Never, 5 min, 15 min, 30 min, 1 hour | Frees memory from tabs you haven't looked at. They reload when you open them. Auto: after 30 minutes (10 while Lite mode is on), and the least recently used one at once when the TV has less than 100 MB free. |
| Maximum open tabs | No limit, 3, 5, 8, 10 | Opening one more tab closes the one you used least recently. |
| Pause videos in background tabs | Off, On | Pauses a video when you switch tabs. |
| Screen saver | Auto (default), Off | Auto: the TV's screen saver comes on as usual, but not while a video or sound plays. Off: no screen saver while the browser is in front, for players where Auto doesn't notice the video. On an OLED TV a still picture can burn in, so use Off only while you watch. |

Tabs playing sound and pinned tabs are never unloaded or closed. Auto means up to 1080p60 in any codec the TV's
decoder supports. On webOS 4, where the decoder only does H.264, Auto means H.264 up to 1080p30.

The video limit works on any site in two ways. When a player asks whether the TV can play a stream above the limit,
TV Tools says no; that's how YouTube and most players choose. It also removes those streams from HLS (`.m3u8`) and
DASH (`.mpd`) playlists before the player reads them. At least the smallest stream always stays, and a plain single
`.mp4` plays as it is.

### Flags for testing

For testing, a few switches can be set over SSH (Developer Mode or a rooted TV) in
`/tmp/io.github.sarahahzub.chromium/media.opts`, one per line. The folder appears after the browser has opened once.
Close and reopen the browser to apply them. A TV restart clears them.

| Flag | What it does |
|---|---|
| `js=lite` | Lite mode on, whatever TV Tools is set to: both the lighter pages and the slower, smaller JavaScript. |
| `js=full` | Lite mode off, whatever TV Tools is set to. |
| `smp=ndl` | webOS 4 only: hardware video through LG's older NDL player instead of the buffered player (1.1.0 and older). |
| `esaudio=off` | webOS 5 and newer: a video's AAC or Opus sound is decoded by the browser and sent to the TV as PCM, as in 1.1.7 and older, instead of going to the TV's own decoder. `esaudio=aac` does this for Opus only. |
| `esaudio=on` | webOS 4 (test): a video's AAC sound goes to the TV's own decoder instead of being decoded by the browser. Opus sound (most YouTube videos) stays as before. |
| `omnibox=lite` | A lighter address bar for the remote: 5 suggestions, fewer suggestion sources, and suggestions only after a short pause in typing. On an LG C1 it reacts in about 90 ms instead of 160 ms. |

For example: `echo js=full >> /tmp/io.github.sarahahzub.chromium/media.opts`

## Install

### Homebrew Channel

Chromium Browser is in Homebrew Channel's main repository.

1. Install [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) on the TV (no root needed).
2. Open Homebrew Channel, find **Chromium Browser** in the app list and select Install.

New releases show up there as updates. Updating keeps your bookmarks and settings.

If you added this project's own repository (`.../WebOS-Chromium/main/webosbrew/apps.json`) earlier, keep it until
you've [moved from the old Chromium app](#moving-from-the-old-chromium-app): the old app's last update is only there.
After that you can remove it in Homebrew Channel's settings.

### Moving from the old Chromium app

Up to 0.0.66 the app was called Chromium, with the id `org.nativechromium.browser`. From 1.0.0 it's **Chromium
Browser**, `io.github.sarahahzub.chromium`, because Homebrew Channel's main repository wants app ids under a name
the developer owns. webOS can't rename an installed app, so it's a new app:

1. Update the old app in Homebrew Channel. Its last update, 0.0.67, is called **Chromium (old)** and has a small OLD
   badge. Open it once: it shows a "Chromium has moved" page and leaves a copy of your bookmarks and history.
2. Install Chromium Browser and open it. Your bookmarks and history come over by themselves, even if you opened
   Chromium Browser first.
3. Saved passwords and site logins don't move, so sign in again. Then remove Chromium (old). Until you do, the copy
   of your bookmarks and history stays in its folder, where other apps on the TV can read it.

### Developer Mode

1. Turn on Developer Mode on the TV (LG's Developer Mode app) and connect your PC with `ares-setup-device`.
2. Download `io.github.sarahahzub.chromium_<version>_arm.ipk` from
   [Releases](https://github.com/sarahahzub/WebOS-Chromium/releases).
3. `ares-install -d <your-tv> io.github.sarahahzub.chromium_<version>_arm.ipk`
4. Open Chromium Browser from the TV's app list.

## Supported TVs

webOS 4.4 (2018-2019 models) and newer. To check yours: Settings → Support → TV Information → webOS TV Version.
The "Software version" (for example `05.40.97`) is the firmware number, not the webOS version. On older TVs the
app shows a short message and closes.

Reported working by testers:

| TV | webOS | Report |
|---|---|---|
| LG 43UR7500PSC | 10.3.1 | our test TV |
| LG OLED65C3PUA (C3) | 8 | [#9](https://github.com/sarahahzub/WebOS-Chromium/issues/9) |
| LG LQ630B6LA | 7.6.0 | [#8](https://github.com/sarahahzub/WebOS-Chromium/issues/8) |
| LG C1 | 6.5.3 | [#2](https://github.com/sarahahzub/WebOS-Chromium/issues/2) |
| LG OLED55GX6LA (GX) | 5.6.2 | [#11](https://github.com/sarahahzub/WebOS-Chromium/issues/11), [#12](https://github.com/sarahahzub/WebOS-Chromium/issues/12) |
| LG OLED48CX (CX) | 5.5.0 | [#2](https://github.com/sarahahzub/WebOS-Chromium/issues/2) |
| LG OLED65C97LA (C9) | 4.10.2 | [#6](https://github.com/sarahahzub/WebOS-Chromium/issues/6) |

How fast it is depends a lot on the model. If you try it on another TV, please report it with the TV compatibility
issue template, whether it works or not.

## New in 1.1.25

- TV Tools' Screen saver Off now stays on while the browser starts. In 1.1.24 it was off for the first 20-25
  seconds after each start.

## New in 1.1.24

- Settings > Search engine now offers your country's search engines, for example Google, DuckDuckGo, Brave, Bing and
  Ecosia in the US and the UK. Before, every TV got Chromium's list for an unknown country: Google, Bing and Yahoo.
  The browser takes the country from the TV's Settings > General > Location. webOS 4 doesn't give apps the country,
  so there it offers the US list, which also has DuckDuckGo and Brave.
- TV Tools has a Screen saver setting (#45). Auto works as before: the TV's screen saver doesn't come on while a video
  or sound plays. Off keeps it away while the browser is in front, for players where Auto doesn't notice the video.

## New in 1.1.23

- Downloads no longer vanish when Settings > Downloads > "Ask where to save each file" is on, and "Save link as",
  "Save image as", a PDF's download button and "Save page as" now work (#44). webOS has no file dialog for apps, so
  these save straight to the browser's Downloads folder. A file with the same name gets " (1)" added.
- After a download stops with "Disk full", Resume now continues it once there is space again. Before, Resume
  cancelled it.

## New in 1.1.21

- Gamepads work on web pages (USB and Bluetooth pads, for example in browser games and cloud gaming sites). While a
  page uses the pad, webOS 8.3 and newer no longer turn its buttons into remote keys as well.
- Sound in hardware-played videos no longer stutters or repeats short pieces on some TVs (#37). On webOS 5 and newer
  the TV's own decoder now plays AAC and Opus sound, as LG's own browser does. On webOS 4, `esaudio=on` in
  `media.opts` tries the same for AAC sound (a test: please tell us in #37 how it sounds).
- Settings > On startup > "Continue where you left off" now works: the browser reopens your tabs from last time
  (#42). By default each start still opens just the New Tab page.
- TV Tools settings such as Lite mode now stay after more than one start (thanks [@ViieeS](https://github.com/ViieeS), #41).

## New in 1.1.6

- Less running out of memory: when the TV has less than 100 MB free, background tabs are unloaded one at a time
  (the visible tab, tabs playing sound and pinned tabs stay), and tabs you haven't used for 30 minutes are unloaded
  too (10 with Lite mode on). They reload when you open them. TV Tools > Unload background tabs > Auto, the new
  default.
- With less than 200 MB free, the browser trims its caches every 3 minutes (not while a video plays), instead of
  waiting until memory is almost gone.
- TV Tools 2.5.0.

## Using it with the remote

| Key | What it does |
|---|---|
| Arrows | Move focus on the page. Up from the top of a page goes to the toolbar, Up again to the tabs. |
| OK | Click. On a text field it opens LG's keyboard. |
| Back | Closes menus and popups, leaves fullscreen, then goes back. A page that uses Back itself (like YouTube's TV interface) gets it first. On the first page it shows "Press Back again to exit"; a second Back closes the app. |
| Magic Remote pointer | Works as a mouse. |

## Known limitations

- **No Chromium sandbox.** The TV's kernel has no user namespaces or seccomp, and a Developer Mode app can't be
  setuid, so Chromium runs with `--no-sandbox`. All sites share one page process, and the GPU and network code run
  in the browser process. A page that exploits a bug in Chromium could reach everything the browser holds: cookies
  and logins for every site, and saved passwords (stored without a system keyring). The browser still runs as its
  own user inside webOS's app jail. Keep it updated, and think twice before signing in to important accounts or
  saving passwords on the TV. A warning bar says this at every start (it has a Hide button, and from the third start
  "Don't show again").
- Google traffic that stays: the New Tab page talks to www.google.com and www.gstatic.com because Google is the
  default search engine. Choosing another search engine in Settings stops that.
- No DRM: there's no Widevine, so Netflix, Prime Video and similar sites won't play.
- No Google account sync. Chromium builds have no Google API keys, so the account menu says sync isn't available.
- Memory: the TV shares its RAM between all running apps (about 630 MB on our test TV), so several heavy tabs get
  slow.
- Cloudflare checks can take a while on a TV.
- No file dialog: webOS has none for apps. Downloads and saved pages always go to the browser's Downloads folder,
  and file uploads, a site's own file pickers and the download location's "Change" button don't work yet.
- On some TVs, video still stutters a little, and with an eARC sound bar the sound can stay off until you switch
  the TV's sound output once. We're still working on both.

## Roadmap

What we're working towards, in no fixed order and without dates:

- Sync: bookmarks, history and passwords shared with your phone or computer. Google closed Chrome sync to all other
  Chromium builds in 2021, so this would go through another service.
- DRM (Widevine) for Netflix, Prime Video and similar sites. It's the hardest item, and we don't know yet whether it
  can work on the TV.
- HDR video on TVs that support it.
- Lower memory use, so more tabs fit on TVs with little RAM.
- 4K video without having to turn it on in TV Tools.
- Smoother video and faster pages on older TVs.

## Building from source

The source is in [`source/`](source/): our patches to Chromium, the build scripts, the launcher, TV Tools and the
packaging. [`source/BUILDING.md`](source/BUILDING.md) has the steps. You don't need a TV to build it.

The first build is a full Chromium build. It takes a few hours on 64 cores (roughly $15 to $30 on Modal). Later
builds reuse its compile cache and take minutes. Each release's source is tagged with its version.

## Reporting issues

Use the [issue templates](https://github.com/sarahahzub/WebOS-Chromium/issues/new/choose): bug report, TV
compatibility report or feature request. Please include your TV model, webOS version and the app version (Homebrew
Channel or the TV's app list shows it).

## License

This project's patches, scripts and app code are under the BSD 3-Clause license
([`source/LICENSE`](source/LICENSE)), same as Chromium. Chromium's third-party code keeps its own licenses, and
[`source/NOTICE.md`](source/NOTICE.md) lists the other third-party parts. This project isn't affiliated with Google or
LG.
