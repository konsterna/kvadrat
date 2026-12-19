/**
 * Local ESLint rules for Kvadrat.
 *
 * `require-doc-comment` enforces the documentation-comment scope in
 * AGENTS.md: named functions, named arrow functions (which includes
 * React components written as named functions or arrows), and public
 * (exported) types. Inline anonymous callbacks are not named, and test
 * `describe` / `it` blocks are calls, so neither is matched.
 */

const hasDocComment = (sourceCode, node) => {
  const comments = sourceCode.getCommentsBefore(node);
  return comments.some((comment) => comment.type === 'Block' && comment.value.startsWith('*'));
};

const requireDocComment = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Require a documentation comment where AGENTS.md requires one' },
    schema: [],
    messages: {
      missing:
        'Missing documentation comment for {{name}}. AGENTS.md requires one for named functions, named arrow functions, React components, and public types.',
    },
  },
  create(context) {
    const sourceCode = context.sourceCode;
    const check = (node, anchor, name) => {
      if (!hasDocComment(sourceCode, anchor)) {
        context.report({ node, messageId: 'missing', data: { name } });
      }
    };
    const anchorOf = (node) =>
      node.parent && node.parent.type.startsWith('Export') ? node.parent : node;
    return {
      FunctionDeclaration(node) {
        if (node.id) {
          check(node, anchorOf(node), node.id.name);
        }
      },
      VariableDeclarator(node) {
        if (
          node.id.type === 'Identifier' &&
          node.init &&
          (node.init.type === 'ArrowFunctionExpression' ||
            node.init.type === 'FunctionExpression')
        ) {
          check(node, anchorOf(node.parent), node.id.name);
        }
      },
      TSTypeAliasDeclaration(node) {
        if (node.parent && node.parent.type === 'ExportNamedDeclaration') {
          check(node, node.parent, node.id.name);
        }
      },
      TSInterfaceDeclaration(node) {
        if (node.parent && node.parent.type === 'ExportNamedDeclaration') {
          check(node, node.parent, node.id.name);
        }
      },
    };
  },
};

export default { rules: { 'require-doc-comment': requireDocComment } };
