/**
 * Idempotent catalog image optimization.
 *
 * Default mode is dry-run. Production writes require:
 *   npx tsx scripts/optimize-catalog-images.ts --apply --i-understand-this-writes-storage
 *
 * Original storage objects are never deleted. Rollback restores previous
 * database image references from the manifest written during --apply.
 *
 *   npx tsx scripts/optimize-catalog-images.ts
 *   npx tsx scripts/optimize-catalog-images.ts --rollback scripts/data/image-migration-manifest.json
 */
import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import { optimizeCatalogImage } from "../src/lib/catalog/image-optimize";

type ManifestEntry = {
  productId: string;
  slug: string;
  previousImageSrc: string;
  previousImages: Array<{
    id: string;
    storage_path: string;
    public_url: string;
    is_primary?: boolean;
  }>;
  optimizedStoragePath: string;
  optimizedPublicUrl: string;
  originalBytes: number;
  optimizedBytes: number;
  source: string;
};

type Manifest = {
  createdAt: string;
  entries: ManifestEntry[];
};

type LocalFile = {
  path: string;
  tier: number;
  brandFolder: string | null;
};

const LOCAL_ROOTS: Array<{ dir: string; tier: number; recursive: boolean }> = [
  {
    dir: "/Users/enejpolak/Projetki /Fortis podatki/Fortis Slike",
    tier: 0,
    recursive: true,
  },
  { dir: "/Users/enejpolak/Projetki /fortis", tier: 1, recursive: false },
  { dir: "/Users/enejpolak/Downloads", tier: 2, recursive: false },
];

const BRAND_FOLDERS: Record<string, string[]> = {
  "almost-human": ["alomost human", "almost human"],
  "art-brut": ["art brut"],
  baruti: ["barutti", "baruti"],
  barutti: ["barutti", "baruti"],
  bepolar: ["bepolar"],
  "french-cowboy": ["french cowboy"],
  gravel: ["gravel"],
  headspace: ["headspace"],
  hedonik: ["hedonik"],
  kinetic: ["kinetic"],
  "kinetic-parfums-barcelona": ["kinetic"],
  meo: ["meo"],
  "meo-fusciuni": ["meo"],
  "nuit-vagabonde": ["nuit vagabonde"],
  spiritica: ["spiritica"],
  zoologist: ["zoologist"],
  floramara: ["floramara"],
  "baron-filou": ["baron"],
  casati: ["casati"],
};

function loadEnv(file: string) {
  const env: Record<string, string> = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, "utf8").split(/\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    env[t.slice(0, i).trim()] = v;
  }
  return env;
}

function walkFiles(
  dir: string,
  recursive: boolean,
  out: string[] = []
): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) walkFiles(full, true, out);
    } else if (/\.(png|jpe?g|webp|gif)$/i.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function filenameFromUrl(url: string): string {
  const withoutQuery = url.split("?")[0] ?? "";
  const last = withoutQuery.split("/").pop() || "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

function normalizeStem(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\.[^.]+$/, "")
    .replace(/photoroom/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const grid = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) grid[i][0] = i;
  for (let j = 0; j < cols; j++) grid[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(
        grid[i - 1][j] + 1,
        grid[i][j - 1] + 1,
        grid[i - 1][j - 1] + cost
      );
    }
  }
  return grid[a.length][b.length];
}

function brandKeyFromSlug(slug: string): string | null {
  const keys = Object.keys(BRAND_FOLDERS).sort((a, b) => b.length - a.length);
  return keys.find((key) => slug === key || slug.startsWith(`${key}-`)) ?? null;
}

function slugTokens(slug: string, brandKey: string | null): string[] {
  const rest = brandKey && slug.startsWith(`${brandKey}-`)
    ? slug.slice(brandKey.length + 1)
    : slug;
  return rest
    .split("-")
    .map((part) => part.replace(/[^a-z0-9]+/gi, "").toLowerCase())
    .filter((part) => part.length >= 3 && part !== "eau");
}

function tokensInOrder(stem: string, tokens: string[]): boolean {
  let pos = 0;
  for (const token of tokens) {
    const idx = stem.indexOf(token, pos);
    if (idx < 0) return false;
    pos = idx + token.length;
  }
  return true;
}

function tokenInStem(stem: string, token: string): boolean {
  if (stem.includes(token)) return true;
  if (token.length < 5) return false;
  for (const len of [token.length - 1, token.length, token.length + 1]) {
    if (len < 4 || len > stem.length) continue;
    for (let i = 0; i <= stem.length - len; i++) {
      if (levenshtein(stem.slice(i, i + len), token) <= 1) return true;
    }
  }
  return false;
}

function collectLocalFiles(): LocalFile[] {
  const files: LocalFile[] = [];
  for (const root of LOCAL_ROOTS) {
    for (const file of walkFiles(root.dir, root.recursive)) {
      const parent = path.basename(path.dirname(file)).toLowerCase();
      files.push({
        path: file,
        tier: root.tier,
        brandFolder: parent,
      });
    }
  }
  return files;
}

function findLocalSource(
  slug: string,
  imageSrc: string,
  files: LocalFile[]
): { path: string | null; reason?: string } {
  const remoteName = filenameFromUrl(imageSrc);
  const remoteStem = normalizeStem(remoteName);
  const brandKey = brandKeyFromSlug(slug);
  const folders = brandKey ? BRAND_FOLDERS[brandKey] : [];
  const tokens = slugTokens(slug, brandKey);

  const scored = files
    .map((file) => {
      const base = path.basename(file.path);
      const stem = normalizeStem(base);
      let score = 0;
      if (base.toLowerCase() === remoteName.toLowerCase()) score = 100;
      else if (stem && stem === remoteStem) score = 90;
      else if (
        remoteStem.length >= 8 &&
        stem.length >= 8 &&
        levenshtein(stem, remoteStem) <= 1
      ) {
        score = 80;
      } else if (
        folders.includes(file.brandFolder ?? "") &&
        tokens.length > 0 &&
        tokens.every((token) => tokenInStem(stem, token)) &&
        tokensInOrder(stem, tokens)
      ) {
        score = 70;
      } else if (
        folders.includes(file.brandFolder ?? "") &&
        tokens.length > 0 &&
        tokens.every((token) => tokenInStem(stem, token))
      ) {
        score = 60;
      }
      return { file, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => {
      const logoA = a.file.brandFolder?.includes("logoti") ? 1 : 0;
      const logoB = b.file.brandFolder?.includes("logoti") ? 1 : 0;
      return b.score - a.score || a.file.tier - b.file.tier || logoA - logoB;
    });

  if (!scored.length) return { path: null, reason: "missing-local-source" };
  const best = scored[0];
  const rivals = scored.filter(
    (row) =>
      row.score === best.score &&
      row.file.tier === best.file.tier &&
      Boolean(row.file.brandFolder?.includes("logoti")) ===
        Boolean(best.file.brandFolder?.includes("logoti"))
  );
  const uniquePaths = new Set(rivals.map((row) => row.file.path));
  if (uniquePaths.size > 1) {
    return { path: null, reason: "ambiguous-local-source" };
  }
  return { path: best.file.path };
}

async function verifyPublicObject(publicUrl: string): Promise<void> {
  const res = await fetch(publicUrl, { method: "GET" });
  if (!res.ok) {
    throw new Error(`uploaded file was not publicly readable (${res.status})`);
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length < 32) {
    throw new Error("uploaded file was empty");
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const rollbackFlag = process.argv.indexOf("--rollback");
  const apply =
    args.has("--apply") && args.has("--i-understand-this-writes-storage");
  const dryRun = !apply && rollbackFlag < 0;

  const root = path.join(__dirname, "..");
  const env = { ...loadEnv(path.join(root, ".env.local")), ...process.env };
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (rollbackFlag >= 0) {
    const manifestPath = process.argv[rollbackFlag + 1];
    if (!manifestPath) throw new Error("Pass the manifest path after --rollback");
    await rollback(supabase, manifestPath);
    return;
  }

  const localFiles = collectLocalFiles();

  const { data: products, error } = await supabase
    .from("products")
    .select("id, slug, image_src")
    .order("slug");
  if (error) throw error;

  const report: Array<Record<string, unknown>> = [];
  const manifest: Manifest = { createdAt: new Date().toISOString(), entries: [] };

  for (const product of products ?? []) {
    const imageSrc = String(product.image_src || "");
    if (!imageSrc) {
      report.push({ slug: product.slug, status: "skipped-no-image" });
      continue;
    }
    if (imageSrc.includes("/optimized/")) {
      report.push({ slug: product.slug, status: "already-optimized" });
      continue;
    }

    const local = findLocalSource(product.slug, imageSrc, localFiles);
    if (!local.path) {
      report.push({
        slug: product.slug,
        status: local.reason ?? "missing-local-source",
        imageSrc,
      });
      continue;
    }

    const original = fs.readFileSync(local.path);
    const optimized = await optimizeCatalogImage(original);
    const hash = createHash("sha256")
      .update(optimized.buffer)
      .digest("hex")
      .slice(0, 16);
    const storagePath = `products/${product.slug}/optimized/${hash}.${optimized.extension}`;
    report.push({
      slug: product.slug,
      status: dryRun ? "dry-run" : "ready",
      source: local.path,
      originalBytes: optimized.originalBytes,
      optimizedBytes: optimized.optimizedBytes,
      animated: optimized.animated,
      storagePath,
    });

    if (dryRun) continue;

    const { error: uploadError } = await supabase.storage
      .from("catalog")
      .upload(storagePath, optimized.buffer, {
        contentType: optimized.contentType,
        cacheControl: "31536000",
        upsert: false,
      });
    if (uploadError && !/already exists|duplicate/i.test(uploadError.message)) {
      throw new Error(`${product.slug}: ${uploadError.message}`);
    }

    const { data: pub } = supabase.storage.from("catalog").getPublicUrl(storagePath);
    const publicUrl = pub.publicUrl;
    await verifyPublicObject(publicUrl);

    const { data: images, error: imageError } = await supabase
      .from("product_images")
      .select("id, storage_path, public_url, is_primary")
      .eq("product_id", product.id);
    if (imageError) throw imageError;

    const { error: productError } = await supabase
      .from("products")
      .update({
        image_src: publicUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", product.id);
    if (productError) throw productError;

    const rowsToUpdate = (images ?? []).filter(
      (image) => image.is_primary || image.public_url === imageSrc
    );
    for (const image of rowsToUpdate) {
      const { error: imageUpdateError } = await supabase
        .from("product_images")
        .update({
          storage_path: storagePath,
          public_url: publicUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", image.id);
      if (imageUpdateError) throw imageUpdateError;
    }

    manifest.entries.push({
      productId: product.id,
      slug: product.slug,
      previousImageSrc: imageSrc,
      previousImages: images ?? [],
      optimizedStoragePath: storagePath,
      optimizedPublicUrl: publicUrl,
      originalBytes: optimized.originalBytes,
      optimizedBytes: optimized.optimizedBytes,
      source: local.path,
    });
  }

  if (!dryRun) {
    const manifestPath = path.join(root, "scripts/data/image-migration-manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`Wrote rollback manifest ${manifestPath}`);
  }

  const originalTotal = report.reduce(
    (sum, row) => sum + Number(row.originalBytes || 0),
    0
  );
  const optimizedTotal = report.reduce(
    (sum, row) => sum + Number(row.optimizedBytes || 0),
    0
  );
  console.log(
    JSON.stringify(
      {
        mode: dryRun ? "dry-run" : "apply",
        products: report.length,
        originalTotal,
        optimizedTotal,
        report,
      },
      null,
      2
    )
  );
}

async function rollback(supabase: SupabaseClient, manifestPath: string) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Manifest;
  for (const entry of manifest.entries) {
    const { error } = await supabase
      .from("products")
      .update({
        image_src: entry.previousImageSrc,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entry.productId);
    if (error) throw error;
    for (const image of entry.previousImages) {
      const { error: imageError } = await supabase
        .from("product_images")
        .update({
          storage_path: image.storage_path,
          public_url: image.public_url,
          updated_at: new Date().toISOString(),
        })
        .eq("id", image.id);
      if (imageError) throw imageError;
    }
  }
  console.log(`Rolled back ${manifest.entries.length} product image references.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
