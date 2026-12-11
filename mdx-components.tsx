import type { ComponentType, ReactNode } from "react";

/**
 * MDX components type for @next/mdx compatibility.
 * Using local definition avoids missing 'mdx/types' or '@mdx-js/react' MDXComponents export issues.
 */
type MDXComponents = {
  [key: string]: ComponentType<object> | ((props?: unknown) => ReactNode);
};

export function useMDXComponents(components: MDXComponents): MDXComponents {
  return {
    ...components,
  };
}
