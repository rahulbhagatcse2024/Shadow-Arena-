<?php
declare(strict_types=1);

const SCORE_LIMIT = 20;
const MAX_SCORE = 50000;
const MAX_BODY = 1024;
const STORAGE_HEADER = "<?php http_response_code(404); exit; ?>\n";
const NAME_PATTERN = '/\A[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{1,17}\z/u';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_THROW_ON_ERROR);
    exit;
}

function validEntry(array $entry): bool
{
    return is_string($entry['id'] ?? null) && preg_match('/\A[a-f0-9]{32}\z/', $entry['id']) === 1
        && is_string($entry['name'] ?? null) && preg_match(NAME_PATTERN, $entry['name']) === 1
        && is_int($entry['score'] ?? null) && $entry['score'] >= 1 && $entry['score'] <= MAX_SCORE
        && is_int($entry['cleared'] ?? null) && $entry['cleared'] >= 0 && $entry['cleared'] <= 5;
}

function submission(): array
{
    $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
    if ($contentType !== 'application/json') {
        respond(415, ['error' => 'Send the score as JSON.']);
    }

    $body = file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
    if ($body === false || strlen($body) > MAX_BODY) {
        respond(413, ['error' => 'The score submission is too large.']);
    }
    try {
        $input = json_decode($body, true, 4, JSON_THROW_ON_ERROR);
    } catch (JsonException $error) {
        respond(400, ['error' => 'The score submission contains invalid JSON.']);
    }
    if (!is_array($input) || array_is_list($input)) {
        respond(400, ['error' => 'Send a score object.']);
    }

    $entry = [
        'id' => $input['id'] ?? null,
        'name' => is_string($input['name'] ?? null) ? trim($input['name']) : null,
        'score' => $input['score'] ?? null,
        'cleared' => $input['cleared'] ?? null,
    ];
    if (!validEntry($entry)) {
        respond(422, ['error' => 'Enter a valid fighter name, score, and wave count.']);
    }
    return $entry;
}

function readScores(string $path): array
{
    if (!file_exists($path)) {
        return [];
    }
    $stored = @file_get_contents($path, false, null, 0, 16385);
    if ($stored === false || strlen($stored) > 16384 || !str_starts_with($stored, STORAGE_HEADER)) {
        throw new RuntimeException('Invalid score file.');
    }
    $scores = json_decode(substr($stored, strlen(STORAGE_HEADER)), true, 6, JSON_THROW_ON_ERROR);
    if (!is_array($scores) || !array_is_list($scores) || count($scores) > SCORE_LIMIT) {
        throw new RuntimeException('Invalid score list.');
    }
    foreach ($scores as $entry) {
        if (!is_array($entry) || !validEntry($entry) || !is_int($entry['time'] ?? null)) {
            throw new RuntimeException('Invalid stored score.');
        }
    }
    return $scores;
}

function saveScores(string $path, array $scores): void
{
    // Keep the temporary file on the same volume for a single rename commit.
    $temporary = dirname($path) . DIRECTORY_SEPARATOR . '.arena-' . bin2hex(random_bytes(12)) . '.php';
    $data = STORAGE_HEADER . json_encode($scores, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    try {
        if (@file_put_contents($temporary, $data, LOCK_EX) !== strlen($data) || !@rename($temporary, $path)) {
            throw new RuntimeException('Could not commit scores.');
        }
    } finally {
        if (is_file($temporary)) {
            @unlink($temporary);
        }
    }
}

function publicScores(array $scores): array
{
    return array_map(static fn(array $entry): array => [
        'name' => $entry['name'], 'score' => $entry['score'], 'cleared' => $entry['cleared'],
    ], $scores);
}

function handleScores(string $path, ?array $submission): array
{
    // Lock a separate, stable file so readers and writers share a lock after any rename.
    $lock = @fopen($path . '.lock', 'c');
    if ($lock === false) {
        throw new RuntimeException('Could not open score lock.');
    }
    try {
        if (!flock($lock, $submission === null ? LOCK_SH : LOCK_EX)) {
            throw new RuntimeException('Could not lock scores.');
        }
        $scores = readScores($path);
        if ($submission === null) {
            return [200, ['scores' => publicScores($scores)]];
        }

        foreach ($scores as $index => $entry) {
            if ($entry['id'] !== $submission['id']) {
                continue;
            }
            if (array_intersect_key($entry, $submission) !== $submission) {
                return [409, ['error' => 'This run already has a saved score.']];
            }
            return [200, ['rank' => $index + 1]];
        }

        $scores[] = $submission + ['time' => (int) (microtime(true) * 1000)];
        usort($scores, static fn(array $a, array $b): int =>
            ($b['score'] <=> $a['score']) ?: ($b['cleared'] <=> $a['cleared'])
            ?: ($a['time'] <=> $b['time']) ?: strcmp($a['id'], $b['id']));
        $scores = array_slice($scores, 0, SCORE_LIMIT);
        $index = array_search($submission['id'], array_column($scores, 'id'), true);
        if ($index === false) {
            return [200, ['rank' => null]];
        }
        saveScores($path, $scores);
        return [201, ['rank' => $index + 1]];
    } finally {
        fclose($lock);
    }
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'GET' && $method !== 'POST') {
    header('Allow: GET, POST');
    respond(405, ['error' => 'Use GET to read scores or POST to submit one.']);
}
$entry = $method === 'POST' ? submission() : null;
$storage = getenv('SHADOW_ARENA_SCORE_FILE') ?: __DIR__ . DIRECTORY_SEPARATOR . '.arena-scores.php';

try {
    [$status, $payload] = handleScores($storage, $entry);
    respond($status, $payload);
} catch (Throwable $error) {
    error_log('Shadow Arena leaderboard: ' . $error->getMessage());
    respond(503, ['error' => 'Score storage is unavailable. Try again later.']);
}
