import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { registerSchema, validate } from "@hyperjump/json-schema/draft-2020-12";
import { CoverageMapService, TestCoverageEvaluationPlugin } from "./index.js";
import { censorCoverageMap } from "./test-utils.js";

describe("TestCoverageEvaluationPlugin", () => {
  /** @type CoverageMapService */
  let coverageMapService;

  const fixtureDirectory = ".test-coverage-evaluation-plugin-fixtures";

  /** @type string */
  let fixturePath;

  /** @type (fixturePath: string, schemaJson: string) => Promise<void> */
  const addSchemaFile = async (fileName, schemaJson) => {
    fixturePath = resolve(fixtureDirectory, fileName);
    await writeFile(fixturePath, schemaJson);

    await coverageMapService.addFromFile(fixturePath);
  };

  beforeAll(async () => {
    await mkdir(fixtureDirectory, { recursive: true });
  });

  afterAll(async () => {
    await rm(fixtureDirectory, { recursive: true });
  });

  afterEach(async () => {
    await rm(fixturePath);
  });

  beforeEach(() => {
    coverageMapService = new CoverageMapService();
  });

  test("root schema", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema"
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, 42, { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("passing branching keyword", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "number"
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, 42, { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("failing branching keyword", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "number"
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, "foo", { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("both branches of a branching keyword", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "number"
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, 42, { plugins: [testCoveragePlugin] });
    await validate(`${fixtureDirectory}/subject.schema.json`, "foo", { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("coverage counters are isolated between plugin instances", async () => {
    await addSchemaFile("isolated.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "number"
}`);
    const first = new TestCoverageEvaluationPlugin(coverageMapService);
    const second = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/isolated.schema.json`, 42, { plugins: [first] });
    await validate(`${fixtureDirectory}/isolated.schema.json`, "foo", { plugins: [second] });

    const firstCoverage = first.coverage[fixturePath];
    const secondCoverage = second.coverage[fixturePath];
    const [schemaUri] = Object.keys(firstCoverage.fnMap);
    const template = coverageMapService.getCoverageMap(schemaUri)[fixturePath];

    expect(Object.values(firstCoverage.s)).toEqual([1]);
    expect(Object.values(firstCoverage.b)).toEqual([[0, 1]]);
    expect(Object.values(firstCoverage.f)).toEqual([1]);
    expect(Object.values(secondCoverage.s)).toEqual([1]);
    expect(Object.values(secondCoverage.b)).toEqual([[1, 0]]);
    expect(Object.values(secondCoverage.f)).toEqual([1]);
    expect(Object.values(template.s)).toEqual([0]);
    expect(Object.values(template.b)).toEqual([[0, 0]]);
    expect(Object.values(template.f)).toEqual([0]);
  });

  test("non-branching keyword", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Foo"
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, 42, { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("non-statement keyword", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$comment": "Foo"
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, 42, { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("sub-schema", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "properties": {
    "foo": true
  }
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, { foo: 42 }, { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("sub-schema that isn't evaluated", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "properties": {
    "foo": true
  }
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, 42, { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("embedded schema", async () => {
    await addSchemaFile("subject.schema.json", `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "properties": {
    "foo": { "$ref": "#/$defs/foo" }
  },
  "$defs": {
    "foo": { "type": "number" }
  }
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, { foo: 42 }, { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });

  test("reference to a non-file schema", async () => {
    registerSchema({ type: "number" }, "https://example.com/foo", "https://json-schema.org/draft/2020-12/schema");
    await addSchemaFile("subject.schema.json", `{
  "$id": "https://example.com/subject",
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$ref": "/foo"
}`);
    const testCoveragePlugin = new TestCoverageEvaluationPlugin(coverageMapService);
    await validate(`${fixtureDirectory}/subject.schema.json`, 42, { plugins: [testCoveragePlugin] });

    expect(censorCoverageMap(testCoveragePlugin.coverage)).toMatchSnapshot();
  });
});
