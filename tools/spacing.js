// Oxfmt preserves blank lines. Add them at statement boundaries without splitting comments.
const blocks = new Set([
  "FunctionDeclaration",
  "ClassDeclaration",
  "IfStatement",
  "ForStatement",
  "ForOfStatement",
  "ForInStatement",
  "WhileStatement",
  "SwitchStatement",
  "TryStatement",
]);

function block(statement) {
  const node = statement.declaration ?? statement;

  if (blocks.has(node.type)) return true;

  return statement.parent.type === "Program" && statement.loc.start.line !== statement.loc.end.line;
}

function boundary(previous, current) {
  if (previous.type === "ImportDeclaration") return current.type !== "ImportDeclaration";

  return block(previous) || block(current);
}

function create(context) {
  function check(previous, current) {
    const end = previous.loc.end.line;
    const comments = context.sourceCode.getCommentsBefore(current);
    const start = comments.find((comment) => comment.loc.start.line > end) ?? current;

    if (start.loc.start.line !== end + 1) return;

    context.report({
      node: current,
      message: "Separate adjacent blocks with a blank line.",
      fix: (fixer) => fixer.insertTextBefore(start, "\n" + " ".repeat(start.loc.start.column)),
    });
  }

  function separate({ body }) {
    for (const [index, current] of body.entries()) {
      const previous = body[index - 1];

      if (previous && boundary(previous, current)) check(previous, current);
    }
  }

  return { Program: separate, BlockStatement: separate };
}

export default {
  meta: { name: "spacing" },
  rules: { blocks: { meta: { type: "layout", fixable: "whitespace" }, create } },
};
