import { openDisplay } from "../src/node.ts";

const display = await openDisplay({ kanji: true });
await display.init();
await display.show(["いらっしゃいませ", "合計 ¥1,280"]);
await display.close();
process.exit(0);
