import { describe, expect, it } from "vitest";
import {
  buildFeatureModulesFromClues,
  extractFeatureCluesFromFile,
  formatFeatureCluesForPrompt,
} from "../src/scanner/featureExtractor.js";

describe("extractFeatureCluesFromFile", () => {
  it("extracts Laravel routes and resource actions into user-facing labels", () => {
    const content = `
      Route::post('/login', [AuthController::class, 'login']);
      Route::resource('orders', OrderController::class);
      Route::post('/orders/{id}/approve', [OrderController::class, 'approve']);
    `;
    const clues = extractFeatureCluesFromFile("routes/web.php", content);
    const labels = clues.map((c) => `${c.moduleHint} -> ${c.label}`);
    expect(labels).toContain("Authentication -> User Login");
    expect(labels).toContain("Orders -> Create Order");
    expect(labels).toContain("Orders -> View Orders");
    expect(labels).toContain("Orders -> Approve Order");
  });

  it("extracts Express routes and controller action methods", () => {
    const routeClues = extractFeatureCluesFromFile(
      "routes/files.js",
      `
      router.post('/files/upload', uploadFile);
      router.get('/files', listFiles);
      `,
    );
    expect(routeClues.map((c) => `${c.moduleHint} -> ${c.label}`)).toContain("Files -> Upload File");

    const controllerClues = extractFeatureCluesFromFile(
      "app/Http/Controllers/OrderController.php",
      `
      class OrderController {
        public function __construct() {}
        public function store() {}
        public function approveOrder() {}
      }
      `,
    );
    const labels = controllerClues.map((c) => `${c.moduleHint} -> ${c.label}`);
    expect(labels).toContain("Orders -> Create Order");
    expect(labels).toContain("Orders -> Approve Order");
    expect(labels.some((l) => l.toLowerCase().includes("construct"))).toBe(false);
  });

  it("extracts page headings from Vue/HTML views instead of raw folder names", () => {
    const clues = extractFeatureCluesFromFile(
      "src/pages/CreateFile.vue",
      `<template><div><h1>Create New File</h1></div></template>`,
    );
    expect(clues).toHaveLength(1);
    expect(clues[0].label).toBe("Create New File");
    expect(clues[0].moduleHint).not.toBe("Src");
    expect(clues[0].moduleHint).not.toBe("Pages");
  });

  it("merges multi-file clues under one user-facing module and formats prompt lines", () => {
    const c1 = extractFeatureCluesFromFile("routes/web.php", `Route::post('/orders', [OrderController::class, 'store']);`);
    const c2 = extractFeatureCluesFromFile("app/Http/Controllers/OrderController.php", `public function store() {}`);
    const modules = buildFeatureModulesFromClues([...c1, ...c2], ["routes/web.php", "app/Http/Controllers/OrderController.php"]);

    expect(modules).toHaveLength(1);
    expect(modules[0].name).toBe("Orders");
    const createOrder = modules[0].flows.find((f) => f.name === "Create Order");
    expect(createOrder?.paths).toContain("routes/web.php");
    expect(createOrder?.paths).toContain("app/Http/Controllers/OrderController.php");

    const promptText = formatFeatureCluesForPrompt([...c1, ...c2]);
    expect(promptText).toContain("Orders -> Create Order");
  });
});
