![Recall Type. As you type, the font marks “I will”, “e-mail” and “Thank you,” in blue.](builder/demo.gif)

**Recall Type turns your writing habits into a font.** If you usually write “I’ll email the details”, the font can underline “I will e-mail” as you type. Change the words and the marks disappear. Copy the sentence and you get exactly what you typed.

[Download Recall.ttf](./Recall.ttf?raw=true) · 137 KB

## Try it

Install the example font, select **Recall 6D18D035** in an editor that supports OpenType color fonts, and type `I will e-mail you the details.` The font draws the marks on its own. No JavaScript, no model, no internet connection.

You can also try it without installing anything. Download this repository with **Code → Download ZIP**, unzip it, and open `builder/index.html` in Chrome. The example is editable.

## Make your own

1. Click **Open Recall.ttf** and choose the file at the top of the unzipped folder.
2. Paste a few samples of your writing, or switch to **Style guide** and try `Prefer colour over color`.
3. Review the suggested rules, type in the preview, and click **Download .ttf**.

The builder runs locally in your browser. It looks for consistent choices across different sentences. You can also add rules by hand. Your samples stay in the tab. Anyone with the font can read the pairs you select.

## Inside the file

The example comes from two short messages. The builder picked up the contraction `I’ll`, the spelling `email` and the sign-off `Thanks,`. We added one rule by hand, `Kindly → Please`.

[The builder](builder/font.js) writes matching rules into the OpenType `GSUB` table. When the text matches, the editor draws alternate letters with blue dashes from `COLR` and `CPAL`. The `RCLL` table keeps a readable copy of the wording pairs.

Matches are case-sensitive and can break across lines or formatting changes. The font can flag up to 24 personal phrases. To teach it a new preference, build another copy.

<details>
<summary>Run the tests</summary>

With Node.js 22 or newer, run `node --test builder/test/*.test.mjs` in the repository root. Install HarfBuzz’s `hb-shape` to include the rendering tests.

</details>

[MIT license](LICENSE) for the builder. [SIL Open Font License 1.1](builder/OFL.txt) for the font and its derivatives, based on [Inter](https://github.com/rsms/inter).
