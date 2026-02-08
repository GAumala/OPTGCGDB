# OPTCGDB

This project builds **cards.sql**: a SQL file of `INSERT` statements that populate a `products` table with card data. Card metadata is read from JSON files (e.g. under `punk-records/`), images are downloaded, optimized, uploaded to S3-compatible storage (e.g. DigitalOcean Spaces), and each row is written with the resulting CDN image URL.

The source data comes from [buhbbl/punk-records](https://github.com/buhbbl/punk-records).

## Usage

```bash
node insertPunkRecords.js <directory> <cardset>
```

Example: process one set and append to `cards.sql`:

```bash
node insertPunkRecords.js punk-records/569003 ST03
```

## Configuration

Image uploads use an S3-compatible client (e.g. DigitalOcean Spaces). Credentials and bucket settings are read from **cdn.json** in the current working directory. The file is not committed; add it to `.gitignore` if the repo is shared.

**Required keys:**

| Key           | Description |
|---------------|-------------|
| `accessKeyId` | S3 access key (e.g. Spaces API key). |
| `secretKey`   | S3 secret key. |
| `endpoint`    | Region API endpoint only (no bucket in the host). Example: `https://nyc3.digitaloceanspaces.com`. |
| `bucket`      | Bucket (space) name. Public image URLs are built as `https://<bucket>.<endpoint-host>/<key>`. |

Example for DigitalOcean Spaces:

```json
{
  "accessKeyId": "YOUR_SPACES_KEY",
  "secretKey": "YOUR_SPACES_SECRET",
  "endpoint": "https://nyc3.digitaloceanspaces.com",
  "bucket": "your-space-name"
}
```

## Expected `products` table

The generated SQL expects a table with the following definition (PostgreSQL):

```sql
CREATE TABLE products (
  id       SERIAL PRIMARY KEY,
  code     VARCHAR(16)  NOT NULL,
  name     VARCHAR(64)  NOT NULL,
  category VARCHAR(24)  NOT NULL,
  color    VARCHAR(16)  NOT NULL,
  traits   VARCHAR(64)  NOT NULL,
  text     VARCHAR(1024),
  img      VARCHAR(128) NOT NULL,
  game     VARCHAR(8)   NOT NULL,
  cardset  VARCHAR(8)   NOT NULL,
  variant  VARCHAR(8)
);
```
