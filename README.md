# Stickman: Shadow Arena

Fight four armed rivals at Storm Peak, then face Umbra. Play the hosted game at [shadowarena.localsathii.in](https://shadowarena.localsathii.in/).

## Play locally

Install PHP 8.1 or newer, then run this command from the repository root.

```sh
php -S 127.0.0.1:8765
```

Open the [local game](http://127.0.0.1:8765/). PHP stores local scores in an ignored file beside the source. The hosted game has its own shared leaderboard.

| Keys | Action |
| --- | --- |
| A / D | Move |
| W | Jump |
| Q | Dash |
| S | Block |
| E | Swap between the Rift Blade and Pulse Staff |
| F | Weapon strike. Hold to approach and strike repeatedly. |
| Z / X | Punch / kick |
| C / R / Space | Sky Lift / Arc Beam / Breaker |
| Esc | Pause |

## Deploy

The live site uses Cloudflare Workers for static assets and D1 for scores. The Worker handles the same `/leaderboard.php` URL used by the local version. The asset preparation script copies the files that the browser needs into an ignored staging directory.

With Wrangler authenticated to the Cloudflare account that owns the configured Worker, database, and domain, run:

```sh
php deploy/prepare-assets.php
npx wrangler@4.172.0 d1 migrations apply shadow-arena-scores --remote
npx wrangler@4.172.0 deploy
```
