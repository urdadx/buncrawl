# Buncrawl

Give your AI agent structured internet data in Markdown, HTML, JSON and more.

**[Documentation](https://buncrawl.urdadx.com)**

## Install

```bash
curl -fsSL https://raw.githubusercontent.com/urdadx/buncrawl/main/install.sh | sh
```

## Usage

```bash
buncrawl example.com
```

```bash
buncrawl map example.com
```

```bash
buncrawl crawl example.com --limit 50 --out pages
```

```bash
buncrawl batch urls.txt
```

## Run the API server

```bash
docker run -p 3000:3000 ghcr.io/urdadx/buncrawl:latest
```

```bash
curl localhost:3000/v1/scrape \
  -H "content-type: application/json" \
  -d '{"url": "https://example.com", "formats": ["markdown"]}'
```

See [Self-hosting](https://buncrawl.urdadx.com/self-hosting) to add an API key, keep data in a volume or run the binary without Docker.

## Node.js

```bash
npm install @buncrawl/sdk
```

```ts
import { Buncrawl } from "@buncrawl/sdk";

const buncrawl = new Buncrawl({ apiUrl: "http://localhost:3000" });
console.log((await buncrawl.scrape("https://example.com")).markdown);
```

See [sdks/node](sdks/node) or the [Node.js SDK docs](https://buncrawl.urdadx.com/sdks/node).

## Python

```bash
pip install buncrawl
```

```python
from buncrawl import Buncrawl

app = Buncrawl(api_url="http://localhost:3000")
print(app.scrape("https://example.com").markdown)
```

See [sdks/python](sdks/python) or the [Python SDK docs](https://buncrawl.urdadx.com/sdks/python).

## Develop

```bash
pnpm install
```

```bash
pnpm run dev
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
