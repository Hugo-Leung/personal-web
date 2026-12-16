// Search behavior settings.
const SEARCH_CONFIG = Object.freeze({
  // Maximum number of result pages fetched in each search request.
  resultsPerPage: 10,
  // Maximum number of matching excerpts displayed for each result page.
  matchesPerResult: 2,
  // Wait this long after typing stops before running a search.
  inputDebounceMilliseconds: 150,
  // Wait this long after typing stops before syncing the query to the URL.
  urlUpdateDebounceMilliseconds: 500,
  // URL query-string key used to read and store the search term.
  queryParameter: 'q',
});

// Search related user-facing messages.
const SEARCH_MESSAGES = Object.freeze({
  emptyQuery: 'Enter a search term to search the site.',
  loading: 'Searching…',
  noResults: 'No results found.',
  unavailable: 'Search is temporarily unavailable.',
  loadMoreError: 'Unable to load more results. Please try again.',
  fallbackTitle: 'Search result',
});

// KaTeX delimiters.
const MATH_DELIMITERS = [
  { left: '$$', right: '$$', display: true },
  { left: '\\[', right: '\\]', display: true },
  { left: '$', right: '$', display: false },
  { left: '\\(', right: '\\)', display: false },
];

const searchPage = document.querySelector('[data-search-page]');

if (searchPage && searchPage.querySelector('[data-search-client]')) {
  const input = searchPage.querySelector('[data-search-client]');
  const resultsList = searchPage.querySelector('[data-search-results]');
  const status = searchPage.querySelector('[data-search-status]');
  const loadMoreButton = searchPage.querySelector('[data-search-load-more]');
  let searchClientPromise;
  let latestSearch = 0;
  let nextOffset = 0;
  let totalResults = 0;
  let searchTimer;
  let urlUpdateTimer;

  // Lazily load and initialize the search client once, reusing it for later requests.
  function getSearchClient() {
    if (!searchClientPromise) {
      searchClientPromise = import(input.dataset.searchClient)
        .then(async ({ createSearch }) => {
          const client = createSearch();
          await client.init();
          return client;
        })
        .catch((error) => {
          // Allow a later interaction to retry if loading or initialization fails.
          searchClientPromise = undefined;
          throw error;
        });
    }
    return searchClientPromise;
  }

  // Add one matching excerpt, linking its title when available.
  function appendMatch(container, hit) {
    const match = document.createElement('p');
    match.className = 'search-result-match';

    if (hit.title) {
      const link = document.createElement('a');
      link.className = 'search-match-link';
      link.href = hit.url;
      link.textContent = hit.title;
      match.append(link);
    }

    if (hit.snippet) {
      const snippet = document.createElement('span');
      snippet.textContent = `${hit.title ? ' — ' : ''}${hit.snippet}`;
      match.append(snippet);
    }
    container.append(match);
  }

  // Render result pages and their excerpts, then typeset any math in the snippets.
  function appendResults(results) {
    for (const result of results) {
      const hierarchy = Array.isArray(result.hierarchy) ? result.hierarchy : [];
      const hits = Array.isArray(result.hits) ? result.hits : [];
      const item = document.createElement('li');
      item.className = 'search-result';
      const card = document.createElement('div');
      card.className = 'search-result-card';

      const title = document.createElement('h4');
      const titleText = document.createElement('span');
      const pageLink = document.createElement('a');
      pageLink.href = result.url;
      const pageTitle = hierarchy[hierarchy.length - 1];
      titleText.textContent =
        pageTitle || hits[0]?.title || SEARCH_MESSAGES.fallbackTitle;
      pageLink.append(titleText);
      title.append(pageLink);
      card.append(title);

      hits
        .slice(0, SEARCH_CONFIG.matchesPerResult)
        .forEach((hit) => appendMatch(card, hit));
      item.append(card);
      resultsList.append(item);
    }

    if (typeof window.renderMathInElement === 'function') {
      window.renderMathInElement(resultsList, {
        delimiters: MATH_DELIMITERS,
      });
    }
  }

  // Format the visible result count with the correct singular or plural label.
  function formatResultsStatus(count, total) {
    const pageLabel = total === 1 ? 'page' : 'pages';
    return `Showing ${count} of ${total} matching ${pageLabel}.`;
  }

  // Run a fresh search and discard results from older requests that finish later.
  async function runSearch() {
    const query = input.value.trim();
    const searchId = ++latestSearch;
    resultsList.replaceChildren();
    nextOffset = 0;
    totalResults = 0;
    loadMoreButton.hidden = true;
    loadMoreButton.disabled = false;

    if (!query) {
      status.textContent = SEARCH_MESSAGES.emptyQuery;
      return;
    }

    status.textContent = SEARCH_MESSAGES.loading;

    try {
      const client = await getSearchClient();
      const { results, total } = await client.search(query, {
        limit: SEARCH_CONFIG.resultsPerPage,
        groupByPage: true,
      });
      if (searchId !== latestSearch) return;

      if (results.length === 0) {
        status.textContent = SEARCH_MESSAGES.noResults;
        return;
      }

      appendResults(results);
      nextOffset = results.length;
      totalResults = total;
      loadMoreButton.hidden = nextOffset >= totalResults;
      status.textContent = formatResultsStatus(results.length, total);
    } catch (error) {
      if (searchId !== latestSearch) return;
      console.error('Unable to search the site.', error);
      status.textContent = SEARCH_MESSAGES.unavailable;
    }
  }

  // Fetch and append the next result batch for the current search.
  async function loadMoreResults() {
    if (loadMoreButton.disabled || nextOffset >= totalResults) return;

    const searchId = latestSearch;
    const query = input.value.trim();
    loadMoreButton.disabled = true;

    try {
      const client = await getSearchClient();
      const { results, total } = await client.search(query, {
        limit: SEARCH_CONFIG.resultsPerPage,
        offset: nextOffset,
        groupByPage: true,
      });
      if (searchId !== latestSearch) return;

      appendResults(results);
      nextOffset += results.length;
      totalResults = total;
      loadMoreButton.hidden = nextOffset >= totalResults;
      status.textContent = formatResultsStatus(nextOffset, totalResults);
    } catch (error) {
      if (searchId !== latestSearch) return;
      console.error('Unable to load more search results.', error);
      status.textContent = SEARCH_MESSAGES.loadMoreError;
    } finally {
      if (searchId === latestSearch) loadMoreButton.disabled = false;
    }
  }

  // Keep the address-bar query in sync without adding a browser history entry.
  function updateSearchUrl() {
    const url = new URL(window.location.href);
    const query = input.value.trim();
    if (query) url.searchParams.set(SEARCH_CONFIG.queryParameter, query);
    else url.searchParams.delete(SEARCH_CONFIG.queryParameter);
    window.history.replaceState(null, '', url);
  }

  // Submit immediately rather than waiting for the input debounce.
  input.closest('form').addEventListener('submit', (event) => {
    event.preventDefault();
    window.clearTimeout(searchTimer);
    window.clearTimeout(urlUpdateTimer);
    updateSearchUrl();
    runSearch();
  });
  // Load the next batch when the user requests more results.
  loadMoreButton.addEventListener('click', loadMoreResults);

  // Restore a query shared in the URL so it can be searched on page load.
  input.value =
    new URLSearchParams(window.location.search).get(SEARCH_CONFIG.queryParameter) || '';
  // Debounce search and URL updates independently while the user is typing.
  input.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(runSearch, SEARCH_CONFIG.inputDebounceMilliseconds);
    window.clearTimeout(urlUpdateTimer);
    urlUpdateTimer = window.setTimeout(updateSearchUrl, SEARCH_CONFIG.urlUpdateDebounceMilliseconds);
  });
  // Escape clears the query and immediately refreshes the results.
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;

    event.preventDefault();
    input.value = '';
    window.clearTimeout(searchTimer);
    runSearch();
    window.clearTimeout(urlUpdateTimer);
    urlUpdateTimer = window.setTimeout(updateSearchUrl, SEARCH_CONFIG.urlUpdateDebounceMilliseconds);
  });
  if (input.value.trim()) runSearch();
}
