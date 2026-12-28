// In-process double for the small subset of Mongoose used by routes/data.js.
// Unknown filters fail loudly so tests cannot silently match the wrong user.
const Diary = require("../../models/Diary");
const Vocab = require("../../models/Vocab");
const AiUsage = require("../../models/AiUsage");

function matches(row, filter) {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$or") return condition.some((part) => matches(row, part));
    const value = row[key] ?? null;
    if (!condition || typeof condition !== "object") return value === condition;
    return Object.entries(condition).every(([op, target]) => {
      switch (op) {
        case "$exists": return Object.hasOwn(row, key) === target;
        case "$in": return target.includes(value);
        case "$ne": return value !== target;
        case "$gt": return value !== null && value > target;
        case "$gte": return value !== null && value >= target;
        case "$lte": return value !== null && value <= target;
        default: throw new Error("Unsupported fixture filter " + op);
      }
    });
  });
}

function query(value) {
  return {
    sort(order) {
      value.sort((a, b) => {
        for (const [key, direction] of Object.entries(order)) {
          const [left, right] = [a, b].map((row) =>
            key.split(".").reduce((value, part) => value?.[part], row));
          if (left > right) return direction;
          if (left < right) return -direction;
        }
        return 0;
      });
      return this;
    },
    limit(size) { value = value.slice(0, size); return this; },
    lean() { return structuredClone(value); },
    then(resolve) { resolve(this.lean()); },
  };
}

function installMemoryDb() {
  const diaries = [];
  const vocab = [];
  const restore = [];
  let nextId = 1;
  function install(Model, rows, key) {
    function update(filter, changes, { upsert } = {}) {
      let row = rows.find((item) => matches(item, filter));
      if (!row && upsert) {
        if (rows.some((item) => item.userId === filter.userId && item[key] === filter[key])) {
          throw Object.assign(new Error("Duplicate key"), { code: 11000 });
        }
        row = {
          _id: String(nextId++),
          userId: filter.userId,
          [key]: filter[key],
          createdAt: new Date(),
          ...structuredClone(changes.$setOnInsert),
        };
        rows.push(row);
      }
      if (!row) return null;
      Object.assign(row, structuredClone(changes.$set), { updatedAt: new Date() });
      for (const [field, amount] of Object.entries(changes.$inc ?? {})) {
        row[field] = (row[field] ?? 0) + amount;
      }
      return row;
    }
    const methods = {
      find: (filter) => query(rows.filter((row) => matches(row, filter))),
      findOne: (filter) => query(rows.find((row) => matches(row, filter)) ?? null),
      countDocuments: (filter) => rows.filter((row) => matches(row, filter)).length,
      findOneAndUpdate: (...args) => query(update(...args)),
      updateOne: (...args) => ({ matchedCount: update(...args) ? 1 : 0 }),
      deleteOne(filter) {
        const index = rows.findIndex((row) => matches(row, filter));
        if (index < 0) return { deletedCount: 0 };
        rows.splice(index, 1);
        return { deletedCount: 1 };
      },
    };
    for (const [method, stub] of Object.entries(methods)) {
      const previous = Object.getOwnPropertyDescriptor(Model, method);
      restore.push(() => {
        if (previous) Object.defineProperty(Model, method, previous);
        else delete Model[method];
      });
      Model[method] = stub;
    }
  }
  install(Diary, diaries, "dateKey");
  install(Vocab, vocab, "phrase");
  // AI 사용량은 _id로만 찾고 $inc로만 센다.
  const usage = new Map();
  const previousUpdate = Object.getOwnPropertyDescriptor(AiUsage, "findOneAndUpdate");
  restore.push(() => {
    if (previousUpdate) Object.defineProperty(AiUsage, "findOneAndUpdate", previousUpdate);
    else delete AiUsage.findOneAndUpdate;
  });
  AiUsage.findOneAndUpdate = ({ _id }, { $inc, $setOnInsert }) => {
    const row = usage.get(_id) ?? { _id, count: 0, ...$setOnInsert };
    row.count += $inc.count;
    usage.set(_id, row);
    return query(row);
  };
  return { diaries, vocab, usage, restore: () => restore.forEach((undo) => undo()) };
}

module.exports = { installMemoryDb };
