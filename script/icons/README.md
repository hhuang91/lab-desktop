# App icons

This fork doesn't use GitHub's logos: the MIT license grant for GitHub
Desktop excludes them. These files are the source of the replacement icon, an
original mark showing one line of commits made by different people.

- `icon.svg`: the release icon.
- `icon-dev.svg`: the development build icon.
- `glyph.svg`: the single-colour foreground layer for the macOS Icon Composer
  bundles (`app/static/logos/*/icon-logo.icon`).

## Regenerating the icons

After editing the SVGs, render them with the Electron that `npm ci` installs,
then pack the results. On Windows:

```shellsession
$ node_modules/electron/dist/electron.exe script/icons/render.js script/icons <render-dir>
$ node script/icons/pack.js <render-dir> <out-dir>
```

`render.js` writes PNG and raw RGBA images at every size. `pack.js` uses only
Node's standard library to build the Windows `.ico` files, the legacy macOS
`.icns` files and the Windows installer splash GIF.

Copy the results into place:

| From | To |
| --- | --- |
| `<out-dir>/prod-icon-logo.ico` | `app/static/logos/prod/icon-logo.ico` |
| `<out-dir>/dev-icon-logo.ico` | `app/static/logos/dev/icon-logo.ico` |
| `<out-dir>/prod-icon-logo-legacy.icns` | `app/static/logos/prod/icon-logo-legacy.icns` |
| `<out-dir>/dev-icon-logo-legacy.icns` | `app/static/logos/dev/icon-logo-legacy.icns` |
| `<out-dir>/win32-installer-splash.gif` | `app/static/logos/win32-installer-splash.gif` |
| `<render-dir>/prod-512.png` | `app/static/linux/icon-logo.png` |
| `<render-dir>/prod-128.png` | `app/static/common/logo-64x64@2x.png` and `app/static/common/windows-logo-64x64@2x.png` |
| `glyph.svg` | `app/static/logos/*/icon-logo.icon/Assets/commits.svg` |

## macOS builds

macOS builds also need `Assets.car` in `app/static/logos/dev` and
`app/static/logos/prod`. Only Xcode can compile it, so this fork doesn't ship
one: a macOS build fails until you run `script/build-icon-assets.sh` on a Mac
with Xcode 26 or later, rather than shipping GitHub's icon.
