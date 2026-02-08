#!/usr/bin/env node

import fs from "fs/promises";
import path from "path";
import { SpacesClient } from "./src/SpacesClient.js";

const OUTPUT_FILE = "cards.sql";
const BATCH_SIZE = 8;

// Column max lengths
const MAX = {
  code: 16,
  name: 64,
  category: 24,
  color: 16,
  traits: 64,
  text: 1024,
  img: 128,
  game: 8,
  cardset: 8,
  variant: 8,
};

function assertMaxLength(str, max, columnName, cardId) {
  const s = str == null ? "" : String(str);
  if (s.length > max) {
    throw new Error(
      `${columnName} exceeds ${max} chars (${s.length}) for card ${cardId}`,
    );
  }
}

function escapeSql(str) {
  if (str == null) return "NULL";
  return "'" + String(str).replace(/'/g, "''") + "'";
}

async function collectJsonFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((ent) => ent.isFile() && ent.name.endsWith(".json"))
    .map((ent) => path.join(dir, ent.name));
}

function sortAndJoin(arr, separator = ";") {
  if (!Array.isArray(arr) || arr.length === 0) return "";
  return [...arr]
    .sort((a, b) => String(a).localeCompare(String(b)))
    .join(separator);
}

function buildText(effect, trigger) {
  const e =
    effect != null && String(effect).trim() !== "" ? String(effect).trim() : "";
  const t =
    trigger != null && String(trigger).trim() !== ""
      ? String(trigger).trim()
      : "";
  if (e && t) return e + "\n\n" + t;
  if (e) return e;
  if (t) return t;
  return "";
}

function cardFromJson(json, cardset) {
  const rawId = json.id ?? "";
  const cardId = rawId || "?";
  const code = rawId.replace(/_.*$/, "");
  const name = json.name ?? "";
  const category = json.category ?? "";
  const colors = sortAndJoin(json.colors);
  const types = sortAndJoin(json.types);
  const text = buildText(json.effect, json.trigger);
  const img = json.img_full_url ?? "";
  const game = "OP";
  const variant = json.variant ?? null;

  assertMaxLength(code, MAX.code, "code", cardId);
  assertMaxLength(name, MAX.name, "name", cardId);
  assertMaxLength(category, MAX.category, "category", cardId);
  assertMaxLength(colors, MAX.color, "color", cardId);
  assertMaxLength(types, MAX.traits, "traits", cardId);
  assertMaxLength(text, MAX.text, "text", cardId);
  assertMaxLength(game, MAX.game, "game", cardId);
  assertMaxLength(cardset, MAX.cardset, "cardset", cardId);
  if (variant !== null)
    assertMaxLength(variant, MAX.variant, "variant", cardId);

  return {
    code,
    name,
    category,
    color: colors,
    traits: types,
    text,
    img,
    game,
    cardset,
    variant,
  };
}

function rowToInsert(card) {
  const values = [
    escapeSql(card.code),
    escapeSql(card.name),
    escapeSql(card.category),
    escapeSql(card.color),
    escapeSql(card.traits),
    card.text != null && card.text !== "" ? escapeSql(card.text) : "NULL",
    escapeSql(card.game),
    escapeSql(card.cardset),
    card.variant != null && card.variant !== ""
      ? escapeSql(card.variant)
      : "NULL",
  ].join(", ");
  return `INSERT INTO products (code, name, category, color, traits, text, game, cardset, variant) VALUES (${values});`;
}

async function main() {
  const dir = process.argv[2];
  const cardset = process.argv[3];
  if (!dir || !cardset) {
    console.error("Usage: node insertPunkRecords.js <directory> <cardset>");
    process.exit(1);
  }
  const resolvedDir = path.resolve(dir);
  let stat;
  try {
    stat = await fs.stat(resolvedDir);
  } catch (err) {
    console.error("Error:", err.message);
    process.exit(1);
  }
  if (!stat.isDirectory()) {
    console.error("Error: not a directory:", resolvedDir);
    process.exit(1);
  }
  if (String(cardset).length > MAX.cardset) {
    console.error(`Error: cardset exceeds ${MAX.cardset} chars`);
    process.exit(1);
  }

  const s3 = new SpacesClient(await SpacesClient.loadConfig());

  const jsonFiles = await collectJsonFiles(resolvedDir);
  console.error(`Found ${jsonFiles.length} JSON files in ${resolvedDir}`);

  const contents = await Promise.all(
    jsonFiles.map((file) => fs.readFile(file, "utf8")),
  );

  const cards = jsonFiles.map((file, i) => {
    const raw = contents[i];
    try {
      const json = JSON.parse(raw);
      return cardFromJson(json, cardset);
    } catch (err) {
      throw new Error(`${file}: ${err.message}`);
    }
  });

  console.error(
    `Uploading ${cards.length} images to S3 in batches of ${BATCH_SIZE}...`,
  );
  for (let i = 0; i < cards.length; i += BATCH_SIZE) {
    const batch = cards.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (card) => {
        const key = [
          "cards",
          card.game,
          card.cardset,
          card.variant,
          card.code + ".jpg",
        ]
          .filter((str) => typeof str == "string")
          .join("/");
        const cdnUrl = await s3.uploadImageFromUrl(card.img, key);
        card.img = cdnUrl;
        assertMaxLength(card.img, MAX.img, "img", card.code);
      }),
    );
  }

  const lines = cards.map((card) => rowToInsert(card));

  const header = `-- ${new Date().toISOString()} set ${cardset}\n`;
  await fs.appendFile(OUTPUT_FILE, header + lines.join("\n") + "\n\n");
  console.error(`Appended ${lines.length} INSERT statements to ${OUTPUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
