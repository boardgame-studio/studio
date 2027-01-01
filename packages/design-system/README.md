# Design system

The look and the parts that the Studio, the [core](https://github.com/boardgame-studio/core) and the website of Boardgame Studio share: colors, fonts, buttons, dialogs, lists and charts.

It is for these programs only. A game does not need it, and it is not on npm.

## What belongs here

A part belongs here when at least two of the programs show it. It gets plain data and functions, and knows nothing about the engine, a server or a page. What needs the engine, such as the tools beside a match, is in the core.

- **All colors are in `src/theme.css`,** and each has a purpose, such as playing or simulations. A color never speaks alone: an icon or a word is always with it.
- **The parts are React components with Tailwind classes,** one file in `src` for each.

## Use it

The Studio has it in its workspace. The others install the file of a release, which is already built:

```json
"@boardgame-studio/design-system": "https://github.com/boardgame-studio/studio/releases/download/design-system-v0.1.0-next.1/design-system.tgz"
```

```css
@import 'tailwindcss';
@import '@boardgame-studio/design-system/tailwind.css';
```

```tsx
import { Button } from '@boardgame-studio/design-system/button';
```

A page without Tailwind imports `theme.css` instead of `tailwind.css`.

## Change it

From the root of this repository:

```sh
pnpm exec playwright install --only-shell chromium # once, for the tests
pnpm test:design                                   # the tests of this package
pnpm try-design ../platform                        # see the change in another repository
```

`try-design` changes only the installed packages there, and nothing that is committed. `pnpm install --force` brings the released version back.

## Release it

1. Raise `version` in its `package.json` with a pull request.
2. After the merge, push a tag with the same version, such as `design-system-v0.2.0`. A workflow checks the package, and makes the release with the file.
3. Change the address in the repositories that need it. An older version keeps working.

## License

[MIT](LICENSE), without the logos and the names.
