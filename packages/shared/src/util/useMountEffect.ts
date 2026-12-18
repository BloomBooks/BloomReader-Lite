import { useEffect } from "react";

/**
 * Runs the effect when the component mounts, and its cleanup (if any) when the component unmounts.
 * Use it instead of `useEffect(effect, [])`: it states the "run on mount" intent, and it holds oxlint's one
 * `react/exhaustive-deps` suppression. See "About React useEffect" in AGENTS.md, and .claude/skills/react-useeffect.
 */
export function useMountEffect(effect: () => void | (() => void)) {
    // oxlint-disable-next-line react/exhaustive-deps
    useEffect(effect, []);
}
