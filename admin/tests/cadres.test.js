import test from "node:test";
import assert from "node:assert/strict";
import { cadreRange, startsAbove, removeRow } from "../src/lib/cadres.js";

test("cadreRange labels", () => {
    assert.equal(cadreRange({ minAmount: 0, maxAmount: 5000 }), "Up to ₹5,000");
    assert.equal(cadreRange({ minAmount: 5000, maxAmount: 10000 }), "₹5,000 - ₹10,000");
    assert.equal(cadreRange({ minAmount: 100000, maxAmount: null }), "Above ₹1,00,000");
    assert.equal(cadreRange({ minAmount: 0, maxAmount: null }), "Any amount");
});

test("startsAbove follows the typed limits; removing the open-ended cadre opens the next highest", () => {
    const rows = [{ key: "a", maxAmount: "5000" }, { key: "b", maxAmount: "20000" }, { key: "c", maxAmount: "" }];
    assert.deepEqual(rows.map((r) => startsAbove(rows, r)), [0, 5000, 20000]);
    assert.deepEqual(removeRow(rows, "c"), [{ key: "a", maxAmount: "5000" }, { key: "b", maxAmount: "" }]);
    assert.deepEqual(removeRow(rows, "a").map((r) => r.maxAmount), ["20000", ""]);
});
