# Third-party notices

The Astrum Scena core is licensed under the MIT License (see `LICENSE`). This file lists every asset
the package ships under `src/assets/` and in the site skeleton, and the icons built into its code, with
the source and licence of each. An asset whose source is "original" belongs to the core and is covered by its MIT License.

Dependencies installed from npm (PhotoSwipe 5, Swiper and the others in `package.json`) are not
listed: they carry their own licences, and the core only imports their code and CSS.

## Assets

| File                                        | Source                                                         | Licence      |
| ------------------------------------------- | -------------------------------------------------------------- | ------------ |
| `src/assets/icons/menu/bookmark.svg`        | based on Typicons by Stephen Hutchings                         | CC BY-SA 4.0 |
| `src/assets/icons/menu/grid.svg`            | original                                                       | MIT          |
| `src/assets/icons/menu/image.svg`           | based on Typicons by Stephen Hutchings (`image-outline`)       | CC BY-SA 4.0 |
| `src/assets/icons/menu/mail.svg`            | based on Typicons by Stephen Hutchings                         | CC BY-SA 4.0 |
| `src/assets/icons/menu/person.svg`          | original                                                       | MIT          |
| `src/assets/icons/menu/text.svg`            | original                                                       | MIT          |
| `src/assets/icons/document-placeholder.svg` | based on Typicons by Stephen Hutchings (`image-outline`)       | CC BY-SA 4.0 |
| `src/assets/icons/external-link.svg`        | original                                                       | MIT          |
| `src/assets/icons/social/contacts.svg`      | original                                                       | MIT          |
| `src/assets/icons/social/facebook.svg`      | original                                                       | MIT          |
| `src/assets/icons/social/github.svg`        | Material Design Icons by Pictogrammers (`github`)              | Apache-2.0   |
| `src/assets/icons/social/instagram.svg`     | original                                                       | MIT          |
| `src/assets/icons/social/telegram.svg`      | Material Design Icons by Pictogrammers (`telegram`)            | Apache-2.0   |
| `src/assets/icons/viewer-skin.svg`          | based on the default skin of PhotoSwipe 4 (`default-skin.svg`) | MIT          |

The callout icons in `src/lib/blocks/callout/icons.ts` are original (MIT), except `home` and
`image`, which are based on Typicons by Stephen Hutchings (`home-outline`, `image-outline`), CC BY-SA
4.0.

The letters of the footer badge in `src/components/footer-marks/outlines.ts` are glyph outlines of the
Ubuntu font (Bold, and a lighter weight in the second line of the logo), Copyright 2010-2011 Canonical
Ltd., licensed under the Ubuntu Font Licence 1.0, whose text is
`templates/site/public/fonts/ubuntu/UFL.txt`. The star and the mountains of the badge are original (MIT).

The icon of a taxonomy dimension (`site.yaml` `content.taxonomy.dimensions.<id>.icon`) is not shipped
in `src/`: the core reads it at build time from its `lucide-static` dependency and embeds the SVG in
the photo page of the site, so the site's output carries it under the Lucide licence below.

## Site skeleton

`astrum-scena init` copies the skeleton of a new site from `templates/site/`. Its watermark
`templates/site/src/assets/images/watermarks/astrum-scena-mark.png` is the original Astrum Scena mark
(MIT). Its fonts are a copy of the Ubuntu font, Copyright 2010-2011 Canonical Ltd., licensed under
the Ubuntu Font Licence 1.0, whose text is `templates/site/public/fonts/ubuntu/UFL.txt` and travels
with them into the site:

- `templates/site/public/fonts/ubuntu/UFL.txt`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-cyrillic_latin-500.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-cyrillic_latin-500italic.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-cyrillic_latin-700.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-cyrillic_latin-italic.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-cyrillic_latin-regular.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-latin-500.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-latin-500italic.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-latin-700.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-latin-italic.woff2`
- `templates/site/public/fonts/ubuntu/ubuntu-v9-latin-regular.woff2`

## Lucide

The dimension icons are the SVG files of `lucide-static` (Lucide, <https://lucide.dev>,
<https://github.com/lucide-icons/lucide>), embedded with their licence comment, unchanged except for the
line breaks. Lucide is licensed under the ISC License; the icons Lucide derived from Feather by Cole
Bemis, which the `LICENSE` file of `lucide-static` lists, are also under the MIT License of Feather.

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

```text
The MIT License (MIT)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Typicons

Based on Typicons by Stephen Hutchings, CC BY-SA 4.0.

- Source: Typicons, <https://github.com/stephenhutchings/typicons.font>.
- Files: `src/assets/icons/menu/image.svg`, `src/assets/icons/document-placeholder.svg` and the
  `home` and `image` callout icons of `src/lib/blocks/callout/icons.ts`.
- Changes: the paths were re-encoded and filled with `currentColor`; the document placeholder is
  scaled into a 48 × 32 frame with a grey fill.
- Licence: Creative Commons Attribution-ShareAlike 4.0 International,
  <https://creativecommons.org/licenses/by-sa/4.0/>. These adaptations are distributed under that
  licence, not under the MIT License of the core, and come with no warranty.

## Material Design Icons

The GitHub and Telegram glyphs follow the paths of the `github` and `telegram` icons of Material
Design Icons by Pictogrammers (`@mdi/svg`, <https://github.com/Templarian/MaterialDesign>),
re-encoded and recoloured to `currentColor`. The icons are licensed under the Apache License 2.0,
reproduced below. The GitHub and Telegram logos are trademarks of their owners; the core uses them
only to link to a site's own profiles.

```text
Apache License

Version 2.0, January 2004

http://www.apache.org/licenses/

TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

1. Definitions.

"License" shall mean the terms and conditions for use, reproduction, and distribution as defined by Sections 1 through 9 of this document.

"Licensor" shall mean the copyright owner or entity authorized by the copyright owner that is granting the License.

"Legal Entity" shall mean the union of the acting entity and all other entities that control, are controlled by, or are under common control with that entity. For the purposes of this definition, "control" means (i) the power, direct or indirect, to cause the direction or management of such entity, whether by contract or otherwise, or (ii) ownership of fifty percent (50%) or more of the outstanding shares, or (iii) beneficial ownership of such entity.

"You" (or "Your") shall mean an individual or Legal Entity exercising permissions granted by this License.

"Source" form shall mean the preferred form for making modifications, including but not limited to software source code, documentation source, and configuration files.

"Object" form shall mean any form resulting from mechanical transformation or translation of a Source form, including but not limited to compiled object code, generated documentation, and conversions to other media types.

"Work" shall mean the work of authorship, whether in Source or Object form, made available under the License, as indicated by a copyright notice that is included in or attached to the work (an example is provided in the Appendix below).

"Derivative Works" shall mean any work, whether in Source or Object form, that is based on (or derived from) the Work and for which the editorial revisions, annotations, elaborations, or other modifications represent, as a whole, an original work of authorship. For the purposes of this License, Derivative Works shall not include works that remain separable from, or merely link (or bind by name) to the interfaces of, the Work and Derivative Works thereof.

"Contribution" shall mean any work of authorship, including the original version of the Work and any modifications or additions to that Work or Derivative Works thereof, that is intentionally submitted to Licensor for inclusion in the Work by the copyright owner or by an individual or Legal Entity authorized to submit on behalf of the copyright owner. For the purposes of this definition, "submitted" means any form of electronic, verbal, or written communication sent to the Licensor or its representatives, including but not limited to communication on electronic mailing lists, source code control systems, and issue tracking systems that are managed by, or on behalf of, the Licensor for the purpose of discussing and improving the Work, but excluding communication that is conspicuously marked or otherwise designated in writing by the copyright owner as "Not a Contribution."

"Contributor" shall mean Licensor and any individual or Legal Entity on behalf of whom a Contribution has been received by Licensor and subsequently incorporated within the Work.

2. Grant of Copyright License. Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce, prepare Derivative Works of, publicly display, publicly perform, sublicense, and distribute the Work and such Derivative Works in Source or Object form.

3. Grant of Patent License. Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable (except as stated in this section) patent license to make, have made, use, offer to sell, sell, import, and otherwise transfer the Work, where such license applies only to those patent claims licensable by such Contributor that are necessarily infringed by their Contribution(s) alone or by combination of their Contribution(s) with the Work to which such Contribution(s) was submitted. If You institute patent litigation against any entity (including a cross-claim or counterclaim in a lawsuit) alleging that the Work or a Contribution incorporated within the Work constitutes direct or contributory patent infringement, then any patent licenses granted to You under this License for that Work shall terminate as of the date such litigation is filed.

4. Redistribution. You may reproduce and distribute copies of the Work or Derivative Works thereof in any medium, with or without modifications, and in Source or Object form, provided that You meet the following conditions:

You must give any other recipients of the Work or Derivative Works a copy of this License; and

You must cause any modified files to carry prominent notices stating that You changed the files; and

You must retain, in the Source form of any Derivative Works that You distribute, all copyright, patent, trademark, and attribution notices from the Source form of the Work, excluding those notices that do not pertain to any part of the Derivative Works; and

If the Work includes a "NOTICE" text file as part of its distribution, then any Derivative Works that You distribute must include a readable copy of the attribution notices contained within such NOTICE file, excluding those notices that do not pertain to any part of the Derivative Works, in at least one of the following places: within a NOTICE text file distributed as part of the Derivative Works; within the Source form or documentation, if provided along with the Derivative Works; or, within a display generated by the Derivative Works, if and wherever such third-party notices normally appear. The contents of the NOTICE file are for informational purposes only and do not modify the License. You may add Your own attribution notices within Derivative Works that You distribute, alongside or as an addendum to the NOTICE text from the Work, provided that such additional attribution notices cannot be construed as modifying the License. You may add Your own copyright statement to Your modifications and may provide additional or different license terms and conditions for use, reproduction, or distribution of Your modifications, or for any such Derivative Works as a whole, provided Your use, reproduction, and distribution of the Work otherwise complies with the conditions stated in this License.

5. Submission of Contributions. Unless You explicitly state otherwise, any Contribution intentionally submitted for inclusion in the Work by You to the Licensor shall be under the terms and conditions of this License, without any additional terms or conditions. Notwithstanding the above, nothing herein shall supersede or modify the terms of any separate license agreement you may have executed with Licensor regarding such Contributions.

6. Trademarks. This License does not grant permission to use the trade names, trademarks, service marks, or product names of the Licensor, except as required for reasonable and customary use in describing the origin of the Work and reproducing the content of the NOTICE file.

7. Disclaimer of Warranty. Unless required by applicable law or agreed to in writing, Licensor provides the Work (and each Contributor provides its Contributions) on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied, including, without limitation, any warranties or conditions of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A PARTICULAR PURPOSE. You are solely responsible for determining the appropriateness of using or redistributing the Work and assume any risks associated with Your exercise of permissions under this License.

8. Limitation of Liability. In no event and under no legal theory, whether in tort (including negligence), contract, or otherwise, unless required by applicable law (such as deliberate and grossly negligent acts) or agreed to in writing, shall any Contributor be liable to You for damages, including any direct, indirect, special, incidental, or consequential damages of any character arising as a result of this License or out of the use or inability to use the Work (including but not limited to damages for loss of goodwill, work stoppage, computer failure or malfunction, or any and all other commercial damages or losses), even if such Contributor has been advised of the possibility of such damages.

9. Accepting Warranty or Additional Liability. While redistributing the Work or Derivative Works thereof, You may choose to offer, and charge a fee for, acceptance of support, warranty, indemnity, or other liability obligations and/or rights consistent with this License. However, in accepting such obligations, You may act only on Your own behalf and on Your sole responsibility, not on behalf of any other Contributor, and only if You agree to indemnify, defend, and hold each Contributor harmless for any liability incurred by, or claims asserted against, such Contributor by reason of your accepting any such warranty or additional liability.

END OF TERMS AND CONDITIONS
```

## PhotoSwipe

`src/assets/icons/viewer-skin.svg` keeps the sprite layout (264 × 88) and the shape of several glyphs
of `dist/default-skin/default-skin.svg` of PhotoSwipe 4
(<https://github.com/dimsemenov/PhotoSwipe>), with icons of its own added.

```text
The MIT License (MIT)

Copyright (c) 2014-2019 Dmitry Semenov, http://dimsemenov.com

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
