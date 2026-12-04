const TTS_URL = "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q=";

// Tạo giọng tiếng Việt cho lời nhắc tự gõ (bản web). App iOS gọi thẳng, không qua đây.
async function textToSpeech(request) {
	const text = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 200);
	if (!text) return new Response("Thiếu nội dung", { status: 400 });
	const upstream = await fetch(TTS_URL + encodeURIComponent(text), {
		headers: { "User-Agent": "Mozilla/5.0", Referer: "https://translate.google.com/" },
	});
	if (!upstream.ok) return new Response("Không tạo được giọng", { status: 502 });
	return new Response(upstream.body, {
		headers: {
			"Content-Type": "audio/mpeg",
			"Cache-Control": "public, max-age=2592000",
			"Access-Control-Allow-Origin": "*",
		},
	});
}

export default {
	async fetch(request, env) {
		const { pathname } = new URL(request.url);
		if (pathname === "/api/tts") return textToSpeech(request);
		return env.ASSETS.fetch(request);
	},
};
