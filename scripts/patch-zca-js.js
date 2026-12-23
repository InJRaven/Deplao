'use strict';

/**
 * patch-zca-js.js
 *
 * "Đồng bộ tin nhắn từ điện thoại" (syncMessages) loads Zalo web's libzproto wasm module live from chat.zalo.me.
 * Zalo's December 2026 web build (libzproto_wasm_bg.e4c599f8…) broke zca-js 2.4.0 (latest) in two ways:
 *  1. a new wasm-bindgen import `__wbindgen_error_new` → "unknown import wbg.__wbindgen_error_new";
 *  2. the allocator exports were renumbered (old: export_1 free, export_2 malloc, export_3 realloc;
 *     new: export_1 malloc, export_2 realloc, export_3 free) → zca-js called realloc as malloc → "libzproto crashed: unreachable".
 * This adds the import (same body as the glue Zalo ships: `new Error(string)`) and picks malloc / free by their
 * parameter count (malloc(size, align) = 2, free(ptr, size, align) = 3), which works with both the old and the new
 * module. Applied to both builds of zca-js; idempotent.
 *
 * Runs on postinstall. Remove when zca-js handles the new module itself.
 */

const fs = require('fs');
const path = require('path');

const MARKER = '/* deplao-patch:zproto-v2 */';

const EDITS = [
  {
    from: '__wbindgen_string_new: (ptr, len) => addHeapObject(getString(ptr, len)),',
    to: '__wbindgen_string_new: (ptr, len) => addHeapObject(getString(ptr, len)),\n'
      + '        __wbindgen_error_new: (ptr, len) => addHeapObject(new Error(getString(ptr, len))),',
  },
  {
    from: '    let wasm;\n',
    to: `    let wasm;\n    ${MARKER}\n`
      + '    const wbAlloc = (arity) => ["__wbindgen_export_1", "__wbindgen_export_2", "__wbindgen_export_3"]\n'
      + '        .map((name) => wasm[name]).find((fn) => typeof fn === "function" && fn.length === arity);\n',
  },
  {
    from: 'wasm.__wbindgen_export_2(data.length, 1)',
    to: 'wbAlloc(2)(data.length, 1)',
  },
  {
    from: 'wasm.__wbindgen_export_1(ptr, len, 1)',
    to: 'wbAlloc(3)(ptr, len, 1)',
  },
];

function patch(file) {
  if (!fs.existsSync(file)) {
    console.warn(`[patch-zca-js] ${file} not found - skipping`);
    return;
  }
  const original = fs.readFileSync(file, 'utf8');
  if (original.includes(MARKER)) {
    console.log(`[patch-zca-js] ${path.basename(file)} already patched`);
    return;
  }
  let src = original.replace(/\r\n/g, '\n');
  for (const edit of EDITS) {
    if (!src.includes(edit.from)) {
      console.warn(`[patch-zca-js] ${path.basename(file)}: "${edit.from.trim()}" not found (zca-js changed?) - left unpatched`);
      return;
    }
    src = src.replace(edit.from, edit.to);
  }
  fs.writeFileSync(file, src);
  console.log(`[patch-zca-js] patched ${path.basename(file)}`);
}

const root = path.join(__dirname, '..', 'node_modules', 'zca-js', 'dist');
patch(path.join(root, 'sync', 'zproto.js'));
patch(path.join(root, 'cjs', 'sync', 'zproto.cjs'));
