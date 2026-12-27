$(function () {
    const $row = $(".container-image-effects .row");
    const $filters = $(".image-effect-filters");
    const $search = $("#image-effect-search");
    const $buttons = $filters.find("[data-category]");
    const $status = $(".image-effect-status");

    const words = text => text.normalize("NFKD").toLowerCase().match(/[\p{L}\p{N}.]+/gu) || [];

    const effects = $row.children(".col-image-effect").get().map(element => {
        const { title, author, categories, tags } = element.dataset;
        const categoryIds = categories.split(" ").filter(Boolean);
        const categoryTitles = categoryIds.map(id => $buttons.filter(`[data-category="${id}"]`).contents().first().text());
        const titleWords = words(title);
        return {
            element,
            categories: categoryIds,
            // The joined title lets "windows11" find "Windows 11" and "macos" find "Mac OS 9".
            title: titleWords.join(""),
            words: [...titleWords, ...words([author, tags, ...categoryTitles].join(" "))]
        };
    });

    const $grid = $row.masonry({
        itemSelector: ".col-image-effect:not(.d-none)",
        percentPosition: true,
        // Animated moves can finish after a newer layout and leave cards on top of each other.
        transitionDuration: 0
    });

    $grid.imagesLoaded().progress(() => $grid.masonry("layout"));

    // True when one inserted, missing, wrong or swapped letter separates the two words.
    function isTypo(a, b) {
        if (Math.abs(a.length - b.length) > 1) return false;
        let i = 0;
        while (i < a.length && a[i] === b[i]) i++;
        const restA = a.slice(i), restB = b.slice(i);
        return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1) ||
            (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2));
    }

    function find(query) {
        const terms = words(query);
        const joined = terms.join("");
        const exact = effects.filter(effect => effect.title.includes(joined) ||
            terms.every(term => effect.title.includes(term) || effect.words.some(word => word.startsWith(term))));
        if (exact.length) return exact;
        return effects.filter(effect => terms.every(term => effect.title.includes(term) ||
            effect.words.some(word => word.startsWith(term) || (term.length > 3 && isTypo(term, word)))));
    }

    let category = "";

    function update() {
        const query = $search.val().trim();
        const found = find(query);
        const inCategory = id => found.filter(effect => !id || effect.categories.includes(id));
        const visible = new Set(inCategory(category));

        effects.forEach(effect => effect.element.classList.toggle("d-none", !visible.has(effect)));

        $buttons.each(function () {
            const id = this.dataset.category;
            const count = inCategory(id).length;
            $(this).attr("aria-pressed", String(id === category)).toggleClass("empty", !count).find("span").text(count);
        });

        $status.empty();
        if (!visible.size) {
            const elsewhere = category && found.length;
            $status.append(elsewhere ? "Nothing in this category. " : "No image effects found. ",
                $("<button type='button'>").text(elsewhere ? `Show ${found.length} in all categories` : "Clear search").on("click", () => {
                    if (!elsewhere) $search.val("");
                    category = "";
                    update();
                    $search.trigger("focus");
                }));
        } else if (query || category) {
            $status.text(`Showing ${visible.size} of ${effects.length}`);
        }

        $grid.masonry("reloadItems").masonry("layout");

        const url = new URL(location.href);
        query ? url.searchParams.set("q", query) : url.searchParams.delete("q");
        category ? url.searchParams.set("category", category) : url.searchParams.delete("category");
        if (url.href !== location.href) history.replaceState(history.state, "", url);
    }

    const params = new URLSearchParams(location.search);
    const requested = params.get("category") || "";
    if ($buttons.get().some(button => button.dataset.category === requested)) category = requested;
    $search.val(params.get("q") || "").on("input", update);
    $buttons.on("click", function () {
        category = this.dataset.category;
        update();
    });

    $filters.prop("hidden", false);
    update();
});
