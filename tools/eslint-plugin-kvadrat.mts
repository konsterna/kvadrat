/**
 * Local ESLint rules for Kvadrat.
 *
 * `require-doc-comment` enforces the documentation-comment scope in
 * AGENTS.md: named functions, named arrow functions (which includes
 * React components written as named functions or arrows), and public
 * (exported) types. Inline anonymous callbacks are not named, and test
 * `describe` / `it` blocks are calls, so neither is matched.
 *
 * The types below are the one seam in this file, stated plainly. The
 * nodes this rule judges are typescript-eslint's, and
 * `@typescript-eslint/utils` - where their types live - is not a direct
 * dependency of this repository; adding one to type a sixty-line local
 * rule is the wrong trade, and ESLint's own types know no
 * `TSTypeAliasDeclaration`. So the surface the rule actually touches is
 * stated structurally here: a node's kind, its parent, a name where the
 * grammar gives one, the comments before a node, and reporting. Nothing
 * wider is claimed, there is no `any` and no assertion, and
 * `eslint.config.mts` still has to accept the result as a plugin, which
 * is the check that the seam matches what ESLint asks for. What the seam
 * cannot check is that ESLint really hands each visitor the node its
 * name states; that is ESLint's traversal contract, and the rule firing
 * in CI is its evidence.
 */
import type { Rule } from 'eslint';

/**
 * A syntax node as far as this rule looks: its kind and the node above
 * it. Only the program has no parent, and no visitor here is the program.
 */
type SyntaxNode = {
  readonly type: string;
  readonly parent: SyntaxNode | null;
};

/** A name the grammar states, which is what a refusal names. */
type Identifier = SyntaxNode & {
  readonly type: 'Identifier';
  readonly name: string;
};

/**
 * What a variable declaration can bind. Only an identifier is a name a
 * documentation comment can be required for; a pattern binds several
 * things or none, and is not a named function.
 */
type Binding =
  | Identifier
  | (SyntaxNode & {
      readonly type: 'ArrayPattern' | 'AssignmentPattern' | 'ObjectPattern' | 'RestElement';
    });

/** A function declaration, named or the anonymous default export. */
type FunctionDeclaration = SyntaxNode & {
  readonly type: 'FunctionDeclaration';
  readonly id: Identifier | null;
};

/**
 * One binding of a variable declaration. Its parent always stands - the
 * declaration itself, which is where a comment for the binding is
 * written - so it is not nullable here.
 */
type VariableDeclarator = SyntaxNode & {
  readonly type: 'VariableDeclarator';
  readonly id: Binding;
  readonly init: SyntaxNode | null;
  readonly parent: SyntaxNode;
};

/** A type alias or an interface, public when its parent exports it. */
type TypeDeclaration = SyntaxNode & {
  readonly type: 'TSInterfaceDeclaration' | 'TSTypeAliasDeclaration';
  readonly id: Identifier;
};

/** A comment as far as this rule looks: block or line, and its text. */
type SourceComment = {
  readonly type: 'Block' | 'Line';
  readonly value: string;
};

/**
 * What ESLint hands the rule: ESLint's own JavaScript rule context,
 * with the one thing its types cannot say stated beside it. At run time
 * `getCommentsBefore` answers for a typescript-eslint node exactly as
 * for an ESTree one - both are nodes with a range - but ESLint's type
 * for it names ESTree nodes only, and a `TSTypeAliasDeclaration` is not
 * one. Reporting needs no such addition: ESLint's report descriptor
 * already takes any node with a kind.
 */
type RuleContext = Omit<Rule.RuleContext, 'sourceCode'> & {
  readonly sourceCode: Rule.RuleContext['sourceCode'] & {
    readonly getCommentsBefore: (node: SyntaxNode) => readonly SourceComment[];
  };
};

/**
 * Whether a node carries a documentation comment: a block comment
 * opening with a second star, immediately among the comments before it.
 * A line comment or a plain block comment is a remark, not documentation.
 */
const hasDocComment = (sourceCode: RuleContext['sourceCode'], node: SyntaxNode): boolean =>
  sourceCode
    .getCommentsBefore(node)
    .some((comment) => comment.type === 'Block' && comment.value.startsWith('*'));

const requireDocComment = {
  meta: {
    type: 'suggestion' as const,
    docs: { description: 'Require a documentation comment where AGENTS.md requires one' },
    schema: [],
    messages: {
      missing:
        'Missing documentation comment for {{name}}. AGENTS.md requires one for named functions, named arrow functions, React components, and public types.',
    },
  },
  create(context: RuleContext) {
    const sourceCode = context.sourceCode;
    /** Report one named thing whose anchor carries no documentation comment. */
    const check = (node: SyntaxNode, anchor: SyntaxNode, name: string): void => {
      if (!hasDocComment(sourceCode, anchor)) {
        context.report({ node, messageId: 'missing', data: { name } });
      }
    };
    /**
     * Where the comment for a declaration is written: above the export
     * when there is one, since `export` is what the reader meets first,
     * and above the declaration itself otherwise.
     */
    const anchorOf = (node: SyntaxNode): SyntaxNode =>
      node.parent?.type.startsWith('Export') === true ? node.parent : node;
    return {
      FunctionDeclaration(node: FunctionDeclaration) {
        if (node.id !== null) {
          check(node, anchorOf(node), node.id.name);
        }
      },
      VariableDeclarator(node: VariableDeclarator) {
        if (
          node.id.type === 'Identifier' &&
          node.init !== null &&
          (node.init.type === 'ArrowFunctionExpression' ||
            node.init.type === 'FunctionExpression')
        ) {
          check(node, anchorOf(node.parent), node.id.name);
        }
      },
      TSTypeAliasDeclaration(node: TypeDeclaration) {
        if (node.parent?.type === 'ExportNamedDeclaration') {
          check(node, node.parent, node.id.name);
        }
      },
      TSInterfaceDeclaration(node: TypeDeclaration) {
        if (node.parent?.type === 'ExportNamedDeclaration') {
          check(node, node.parent, node.id.name);
        }
      },
    };
  },
};

export default { rules: { 'require-doc-comment': requireDocComment } };
