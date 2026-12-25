import * as React from "react";
// The first value is read straight from matchMedia, so a phone does not render the desktop layout for one frame first
function readMatch(query) {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}
export function useMediaQuery(query) {
    const [value, setValue] = React.useState(() => readMatch(query));
    React.useEffect(() => {
        function onChange(event) {
            setValue(event.matches);
        }
        const result = matchMedia(query);
        result.addEventListener("change", onChange);
        return () => result.removeEventListener("change", onChange);
    }, [query]);
    return value;
}
export function useIsMobile() {
    return useMediaQuery("(max-width: 768px)");
}
// Same breakpoint as Tailwind's `md:` (min-width 768px): true below it
export function useIsBelowMd() {
    return useMediaQuery("(max-width: 767.98px)");
}
