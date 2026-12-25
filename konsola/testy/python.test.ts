/** Pod jaką nazwą szukamy Pythona — na Windowsie `python3` zwykle nie ma. */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { znajdzPythona, type Proba } from "../python.ts";

/** Udaje komputer: które polecenia działają i które mają openpyxl. */
const komputer = (dziala: string[], zBiblioteka: string[] = []): Proba => (p, kod) =>
  (kod.includes("openpyxl") ? zBiblioteka : dziala).includes(p.polecenie);

describe("Python na Windowsie", () => {
  test("instalator z python.org: jest `python` i `py`, `python3` to zaślepka", () => {
    assert.equal(znajdzPythona("win32", komputer(["python", "py"], ["python", "py"]))?.polecenie, "python");
  });

  test("tylko `py` — woła Pythona 3", () => {
    assert.deepEqual(znajdzPythona("win32", komputer(["py"], ["py"])), { polecenie: "py", argumenty: ["-3"] });
  });

  test("z kilku wybiera tego, który ma openpyxl", () => {
    assert.equal(znajdzPythona("win32", komputer(["python3", "python"], ["python"]))?.polecenie, "python");
  });

  test("żaden nie ma openpyxl — bierze działający, żeby komunikat mówił o bibliotece", () => {
    assert.equal(znajdzPythona("win32", komputer(["py"]))?.polecenie, "py");
  });

  test("nie ma Pythona wcale", () => {
    assert.equal(znajdzPythona("win32", komputer([])), null);
  });

  test("Linux i Mac: zawsze `python3`, bez sprawdzania", () => {
    const nieWolno: Proba = () => { throw new Error("zbędna próba"); };
    assert.equal(znajdzPythona("linux", nieWolno)?.polecenie, "python3");
    assert.equal(znajdzPythona("darwin", nieWolno)?.polecenie, "python3");
  });
});
