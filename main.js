const readline = require('readline');
const https = require('https');
const http = require('http');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function normalizeUrl(input) {
    if (!input) return null;
    input = input.trim();
    if (!/^https?:\/\//i.test(input)) return 'https://' + input;
    return input;
}

// 追加: 指定URLからHTMLを取得
async function fetchHtml(url) {
    return new Promise((resolve) => {
        try {
            const protocol = url.startsWith('https') ? https : http;
            protocol.get(url, (res) => {
                if (res.statusCode !== 200) {
                    // ステータスが200でない場合は null を返す
                    res.resume();
                    resolve(null);
                    return;
                }
                let data = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => data += chunk);
                res.on('end', () => resolve(data));
            }).on('error', () => resolve(null));
        } catch (e) {
            resolve(null);
        }
    });
}

// 追加: skin-paginationNexts 内の a タグ href を抽出し、entrylist-n の n を返す
function extractNextEntryNumberFromHtml(html) {
    if (!html) return null;

    // skin-paginationNexts を含む要素の中を抜き出す(簡易パーサ)
    const sectionMatch = html.match(/<[^>]*class=["'][^"']*\bskin-paginationNexts\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
    const section = sectionMatch ? sectionMatch[1] : html; // 見つからなければ全文から探す

    // その中の a タグ href を取得
    const aMatch = section.match(/<a[^>]*href=(["'])(.*?)\1/i);
    if (!aMatch) return null;
    const href = aMatch[2];

    // href から entrylist-n を抽出
    const nMatch = href.match(/entrylist-(\d+)(?:\.html)?/i);
    if (!nMatch) return { href, n: null };
    return { href, n: parseInt(nMatch[1], 10) };
}

// 修正: skin-blogArchiveBody 内の ul に含まれる a タグ href を抽出
function extractArticleUrlsFromHtml(html) {
    if (!html) return [];
    
    const urls = [];
    
    // skin-blogArchiveBody クラスを持つ div を検索
    const bodyRegex = /<div[^>]*class=["'][^"']*\bskin-blogArchiveBody\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<div[^>]*data-uranus-component=["']archiveFooter["']/i;
    const bodyMatch = html.match(bodyRegex);
    
    if (!bodyMatch) return urls;
    
    const bodySection = bodyMatch[1];
    
    // ul.skin-archiveList を検索
    const ulRegex = /<ul[^>]*class=["'][^"']*\bskin-archiveList\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i;
    const ulMatch = bodySection.match(ulRegex);
    
    if (!ulMatch) return urls;
    
    const ulSection = ulMatch[1];
    
    // li 内の entryItemTitle の a タグ href を取得
    const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let liMatch;
    
    while ((liMatch = liRegex.exec(ulSection)) !== null) {
        const liSection = liMatch[1];
        
        // entryItemTitle 内の a タグを検索
        const titleRegex = /<h2[^>]*data-uranus-component=["']entryItemTitle["'][^>]*>([\s\S]*?)<\/h2>/i;
        const titleMatch = liSection.match(titleRegex);
        
        if (titleMatch) {
            const titleSection = titleMatch[1];
            const aRegex = /<a[^>]*href=(["'])(.*?)\1/i;
            const aMatch = titleSection.match(aRegex);
            
            if (aMatch) {
                const href = aMatch[2];
                if (href && !urls.includes(href)) {
                    urls.push(href);
                }
            }
        }
    }
    
    return urls;
}

rl.question('抽出するウェブサイトのURLまたはホスト名を入力してください: ', async (answer) => {
    const url = normalizeUrl(answer);
    if (!url) {
        console.log('入力がありません。終了します。');
        rl.close();
        return;
    }
    console.log(`抽出対象: ${url}`);

    // entrylist-10000.html を取得して skin-paginationNexts 内の a href と n を抽出
    const targetPage = 10000;
    const targetUrl = `${url}/entrylist-${targetPage}.html`;
    console.log(`\n${targetUrl} を取得中...`);
    
    const html = await fetchHtml(targetUrl);
    if (!html) {
        console.error(`\nエラー: ${targetPage} ページが見つかりません: ${targetUrl}`);
        console.error('プログラムを終了します。');
        rl.close();
        process.exit(1);
        return;
    }
    
    const result = extractNextEntryNumberFromHtml(html);
    if (!result) {
        console.error(`\nエラー: ${targetPage} の skin-paginationNexts 内に a タグが見つかりませんでした。`);
        console.error('プログラムを終了します。');
        rl.close();
        process.exit(1);
        return;
    }
    
    console.log(`\nentrylist-${targetPage}.html 内の skin-paginationNexts にある a href: ${result.href}`);
    
    if (result.n === null) {
        console.error('\nエラー: href に entrylist-n が含まれていませんでした。');
        console.error('プログラムを終了します。');
        rl.close();
        process.exit(1);
        return;
    }
    
    console.log(`entrylist-n の n = ${result.n}`);
    console.log(`\n最大のページ番号: ${result.n}`);
    console.log(`URL: ${url}/entrylist-${result.n}.html`);
    
    // 各entrylistページから記事URLを抽出
    console.log('\n記事URLを抽出中...');
    const articleUrls = [];
    
    // entrylist.html から始めて entrylist-n.html まで取得
    for (let i = 0; i <= result.n; i++) {
        const pageUrl = i === 0 ? `${url}/entrylist.html` : `${url}/entrylist-${i}.html`;
        console.log(`${pageUrl} を取得中... (${i + 1}/${result.n + 1})`);
        
        const pageHtml = await fetchHtml(pageUrl);
        if (pageHtml) {
            const urls = extractArticleUrlsFromHtml(pageHtml);
            articleUrls.push(...urls);
            console.log(`  -> ${urls.length} 件の記事URLを抽出`);
        } else {
            console.log(`  -> ページの取得に失敗`);
        }
    }
    
    console.log(`\n合計 ${articleUrls.length} 件の記事URLを抽出しました`);
    console.log('\n記事URLリスト:');
    articleUrls.forEach((articleUrl, index) => {
        console.log(`${index + 1}. ${articleUrl}`);
    });
    
    rl.close();
});