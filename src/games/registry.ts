import { POOL_TOTALS } from './pools';
import type { GameEngine } from './types';
import { quizEngine } from './quiz/engine';

export interface HowToPlay {
  summary: string;
  steps: string[];
  tip: string;
}

export interface GameDefinition {
  howToPlay: HowToPlay;
  id: string;
  title: string;
  description: string;
  emoji: string;
  decorations: string[];
  theme: 'violet' | 'pink' | 'cyan' | 'orange' | 'emerald' | 'royal' | 'rose' | 'indigo';
  available: boolean;
  players: string;
  duration: string;
  engine?: GameEngine;
}

// Yeni oyunlar aynı oda ve lobi sistemine bu kayıt üzerinden eklenir.
export const games: GameDefinition[] = [
  {
    id: 'quiz',
    howToPlay: {
      "summary": "Soruları en hızlı ve doğru cevaplayan kazanır!",
      "steps": [
        "Büyük ekrandaki veya telefonundaki soruyu oku.",
        "Süre bitmeden telefonundan doğru cevabı seç.",
        "Cevabın kilitlenir; herkes bitirince doğru cevabı birlikte görün."
      ],
      "tip": "Doğru ve hızlı cevap daha çok puan getirir; üst üste doğru bilmek ekstra puan kazandırır."
    },
    title: 'Hızlı Bilgi Yarışması',
    description: 'Bilgini konuştur, hızlı cevapla, puanları topla! Küçük büyük herkes için rengârenk bir yarış.',
    emoji: '🧠',
    decorations: ['⚡', '🏆', '💡'],
    theme: 'violet',
    available: true,
    players: '1–16 oyuncu',
    duration: POOL_TOTALS.quiz + ' eğlenceli soru',
    engine: quizEngine,
  },
  {
    id: 'draw',
    howToPlay: {
      "summary": "Sırayla çizim yapın, diğerleri de çizilen kelimeyi tahmin etsin!",
      "steps": [
        "Sıra sana gelince telefonundan bir kelime seç.",
        "Kelimeyi yazmadan veya söylemeden telefonuna çiz; çizimin büyük ekranda görünür.",
        "Diğer oyuncular çizime bakıp tahminlerini telefonlarından yazar ya da 🎙️ Sesli Cevap ile söyler; doğru söylenen tahmin hemen gönderilir.",
        "Süre bitince veya herkes bilince çizim sırası başka oyuncuya geçer.",
        "Takım Modu'nda lobide Takım'ı seçip takım sayısını belirleyin. Takımları Karıştır ile yeniden dağıtabilir, bir oyuncuya dokunup başka takıma taşıyabilirsiniz. Her takımda en az 2 oyuncu olmalı."
      ],
      "tip": "Takım Modu'nda (4+ oyuncuda varsayılan) oyuncular 2–4 takıma ayrılır; takımlar sırayla oynar ve her seferinde takımdan biri çizer, yalnızca o takımın arkadaşları tahmin eder. Takım ne kadar erken bilirse o kadar çok puan alır: en fazla 100, bilirse en az 20, süre dolarsa 0. Diğer takımlar çizimi izler ve tepki gönderebilir. Bireysel Mod'da erken bilen daha çok puan alır; çizen oyuncu, kelimeyi bilen her arkadaş için 300 puan kazanır."
    },
    title: 'Çiz ve Tahmin Et',
    description: 'Telefonunda çiz, büyük ekranda herkes tahmin etsin. Sanat yeteneği şart değil!',
    emoji: '🎨',
    decorations: ['🖌️', '🌈'],
    theme: 'pink',
    available: true,
    players: '2–16 oyuncu',
    duration: POOL_TOTALS.draw + ' çizilecek kelime',
  },
  {
    id: 'emoji',
    howToPlay: {
      "summary": "Emojileri birleştirip gizli kelimeyi, filmi veya deyimi bul!",
      "steps": [
        "Büyük ekrandaki veya telefonundaki emojilere bak.",
        "Emojilerin birlikte ne anlattığını düşün.",
        "Tahminini telefonuna yazıp gönder ya da 🎙️ Sesli Cevap ile söyle; doğru söylediğinde cevap hemen gönderilir. Yanlışsa süre içinde tekrar deneyebilirsin."
      ],
      "tip": "Hızlı bilen daha çok puan kazanır. Üst üste doğru tahminler sana ekstra puan getirir."
    },
    title: 'Kelime & Emoji Tahmin',
    description: 'Emojilerin anlattığı kelimeyi çöz. İlk bilen puanı kapar!',
    emoji: '🧩',
    decorations: ['🎬', '💬'],
    theme: 'cyan',
    available: true,
    players: '1+ oyuncu',
    duration: POOL_TOTALS.emoji + ' emoji bulmacası',
  },
  {
    id: 'agent',
    howToPlay: {
      "summary": "Herkes aynı gizli kelimeyi bilir, ajan bilmez; ajanı bulmaya çalışın!",
      "steps": [
        "Telefonundaki gizli kartı kimseye göstermeden oku.",
        "Sıran gelince kelimeyle ilgili kısa bir ipucu ver, ama kelimenin kendisini söyleme.",
        "İpuçlarını dinle ve ajan olduğunu düşündüğün oyuncuya oy ver.",
        "Yakalanan ajanın, kelimeyi tahmin ederek puan kazanmak için son bir şansı vardır."
      ],
      "tip": "Ajana oy veren 500 puan alır. Yakalanmayan ajan 1.000 puan kazanır; ajan yakalanırsa kelimeyi bilerek 600 puan alabilir."
    },
    title: 'Ajan Kim?',
    description: 'Herkes gizli kelimeyi biliyor, biri hariç. Aranızdaki ajanı bulabilecek misiniz?',
    emoji: '🕵️',
    decorations: ['🔍', '🎭'],
    theme: 'orange',
    available: true,
    players: '3+ oyuncu',
    duration: POOL_TOTALS.agent + ' gizli kelime',
  },
  {
    id: 'lingo',
    howToPlay: {
      "summary": "Sırayla yarışın; ilk harfi verilen 4–7 harfli kelimeyi bulun!",
      "steps": [
        "Kelimeler ilk etaplarda 4 harfli başlar, sonraki etaplarda 5, 6 ve 7 harfe uzar (7 etapta: 4·4·5·5·6·6·7). Her etapta elenmemiş oyuncular sırayla büyük ekrandaki ortak tahtada yarışır. Her oyuncunun ilk harfi açık, kendine ait yeni bir kelimesi, 5 tahmin hakkı ve süre sınırı vardır.",
        "Sıra sana gelince telefonunda 🎙️ Sesli Söyle düğmesine bas ve kelimeyi söyle: örn. \"kalem\". Kelime duyulunca tahtaya yazılır ve hemen gönderilir. Ses biraz farklı anlaşılırsa oyun duyduğunu en yakın kelimeye çevirebilir. Mikrofon yoksa klavyeyle yazabilirsin.",
        "Söylediğin harfler herkesin gördüğü büyük tahtaya yazılır ve oyun tahminini değerlendirir. Yeşil: doğru yerde, sarı: kelimede var ama başka yerde, gri: kelimede yok. Renkli harf tablosu tüm harflerin durumunu gösterir.",
        "Çalma Hakkı: Sıradaki oyuncu 5 hakkını kullanır veya süresi biterse kelime hemen açılmaz. Diğer oyuncuların (elenenler hariç) 10 saniye içinde basarak cevaplama hakkı vardır; her oyuncu her kelimede bir kez deneyebilir. İlk basan 10 saniyede sesle veya klavyeyle cevaplar. Doğru cevap 500 puan kazandırır ve bu puan Eleme Modu dahil toplam puana eklenir. Yanlışta çalma düğmesi kalan oyuncular için yeniden açılır. Biri bilince, herkes deneyince ya da kimse basmayınca kelime açılır. Tek kişilik oyunda çalma yoktur.",
        "Herkes oynayınca Etap Özeti gösterilir. Eleme Modu'nda toplam puanı en düşük olan elenir ve izleyici olarak emoji gönderebilir; son kalan kazanır.",
        "Klasik Puan Modu'nda ve tek kişilik oyunda seçilen sayıda etap oynanır, ardından Final Podyumu gösterilir."
      ],
      "tip": "Az denemeyle ve hızlı bulursan daha çok puan alırsın. Sürekli dinle açıkken mikrofon tahminlerin arasında açık kalır; duyulan bir kelime kullanılamazsa ne duyulduğu yazılır, tekrar söyleyebilirsin."
    },
    title: 'Kelime Avı',
    description: 'İlk harf bizden, gerisi senden! 4–7 harfli kelimeleri renklerin ipuçlarıyla bul.',
    emoji: '🟩',
    decorations: ['🔤', '✨', '🏆'],
    theme: 'emerald',
    available: true,
    players: '1+ oyuncu',
    duration: POOL_TOTALS.lingo + ' gizli kelime',
  },
  {
    id: 'passaparola',
    howToPlay: {
      "summary": "A'dan Z'ye harf çemberini dolaş, her harfin sorusunu cevapla!",
      "steps": [
        "Herkesin kendi çemberi, soruları ve toplam süresi vardır (varsayılan 120 saniye). Birden fazla kişi oynuyorsa sırayla oynanır; yalnızca sırası gelen oyuncunun süresi akar.",
        "Doğru cevap veren oyuncu kendi çemberinde devam eder. Pas deyince veya yanlış cevap verince sıra sonraki oyuncuya geçer; o oyuncu kaldığı yerden devam eder.",
        "Süresi biten veya çemberini tamamlayan oyuncular atlanır. Tek başına oynarken çemberinde sonuna kadar sen ilerlersin. Kimse oynayamaz hale gelince oyun biter ve podyum gösterilir.",
        "Çemberdeki harfe bak ve o harfle başlayan cevabı telefonuna yaz veya 🎙️ “Basılı tut ve söyle” düğmesini basılı tutarak söyle. Düğmeyi bırakınca cevabın değerlendirilir. İstersen düğmeye bir kez dokunup söyleyebilirsin; sustuğunda veya tekrar dokunduğunda cevap gönderilir.",
        "Doğru cevap hemen kabul edilir ve sonraki harfe geçilir. Çok kelimeli cevaplarda ana kelimeyi söylemek de yeter, örneğin “üst teras” için “teras”.",
        "Yanlış söylersen veya yazarsan “Yanlış! Doğru cevap: …” görünür ve harf kırmızı olur.",
        "Bilmiyorsan mikrofon düğmesine basıp “Pas” de veya Pas düğmesine bas. Pas geçilen harfler süre bitmeden ikinci turda tekrar gelir."
      ],
      "tip": "Her doğru cevap 100 puandır. Eşitlikte süresi daha çok kalan öne geçer. Mikrofon yalnızca düğmeye bastığında dinler; aradaki konuşmalar cevap sayılmaz. Her harfte mikrofon düğmesine yeniden basman gerekir."
    },
    title: 'Harf Çemberi',
    description: 'A’dan Z’ye harf çemberini çevir. Bildiğini söyle, bilmediğine pas de!',
    emoji: '🎡',
    decorations: ['💬', '⭐', '⚡'],
    theme: 'royal',
    available: true,
    players: '1+ oyuncu',
    duration: POOL_TOTALS.passaparola + ' harf sorusu',
  },
  {
    id: 'isimsehir',
    howToPlay: {
      summary: 'Çıkan harfle kategorileri doldur; kimsede olmayan cevap daha çok puan getirir!',
      steps: [
        'Lobide kaç tur oynanacağını seç. Her turda farklı bir harf çıkar; harfi beğenmezseniz “Başka Harf” ile yenisini çekin.',
        'Süre başlayınca herkes kendi telefonundan o harfle başlayan cevapları yazar. Bitiren “Bitti” düğmesine basabilir.',
        'Şehir kategorisinde Türkiye’nin 81 ili geçerlidir. Urfa, Antep, Maraş, İzmit gibi bilinen diğer adları da yazabilirsin; aynı ilin iki farklı adı aynı cevap sayılır.',
        'Süre dolunca ya da herkes bitirince bütün cevaplar büyük ekrandaki tahtada aynı anda görünür ve puanlar otomatik hesaplanır.',
        'Boş ya da yanlış cevap 0, başkasıyla aynı olan doğru cevap 5, kimsede olmayan doğru cevap 10 puan alır.',
        'Oyun doğru bir cevabı tanımazsa ev sahibi tahtadaki cevaba dokunup geçerli sayabilir.',
      ],
      tip: 'Herkesin aklına gelmeyecek cevaplar bulmaya çalış. Yazdıkların süre bitince kendiliğinden sayılır.',
    },
    title: 'İsim Şehir Hayvan',
    description: 'Harf gelsin, kalemler konuşsun! İsim, şehir, hayvan ve daha fazlasını süre bitmeden yaz.',
    emoji: '📝',
    decorations: ['🦁', '🌻'],
    theme: 'rose',
    available: true,
    players: '2–16 oyuncu',
    duration: '8 kategori',
  },
  {
    id: 'hafiza',
    howToPlay: {
      summary: 'Büyük ekrandaki resimlere iyi bak, sonra ne gördüğünü hatırla!',
      steps: [
        'Lobide zorluğu seç: Kolay çocuklar için daha az resim ve daha uzun bakma süresi sunar.',
        'Büyük ekranda birkaç saniyeliğine renkli bir sahne belirir. Resimleri, kutularının renklerini ve yerlerini aklında tut.',
        'Sahne kaybolunca herkes telefonundan soruları cevaplar: Ne vardı, ne yoktu, kaç tane vardı, hangi renkteydi, neredeydi, ne kayboldu ya da ne değişti?',
        'Her sorudan sonra sahne yeniden açılır ve doğru cevap gösterilir.',
      ],
      tip: 'Doğru ve hızlı cevap daha çok puan getirir; üst üste doğru bilmek ekstra puan kazandırır.',
    },
    title: 'Hafıza Ustası',
    description: 'Resimler bir anlığına belirir ve kaybolur. Bakalım en çok kim hatırlayacak?',
    emoji: '👀',
    decorations: ['✨', '❓'],
    theme: 'indigo',
    available: true,
    players: '1–16 oyuncu',
    duration: '3 zorluk seviyesi',
  },
  {
    id: 'halk',
    howToPlay: {
      summary: 'Takımlar “100 kişiye sorduk” sorularının en popüler cevaplarını bulmak için yarışır!',
      steps: [
        'Lobide 2–4 takım seçin. Oyuncular takımlara otomatik dağıtılır; Takımları Karıştır ile yeniden dağıtabilir, bir oyuncuya dokunup başka takıma taşıyabilirsiniz.',
        'Her turda büyük ekranda “100 kişiye sorduk: …” sorusu ve 5 kapalı cevap görünür. Takımlar sırayla cevap verir: Mavi Takım, Kırmızı Takım, Mavi Takım… 3–4 takımla oynarken sıra tüm takımları dolaşır. Her yeni soruda başlayan takım değişir.',
        'Her takımın her soruda 3 tahmin hakkı vardır. Takım içinde oyuncular sırayla cevap verir; telefonunda “Senin sıran!” yazan oyuncu cevabını yazar ya da 🎙️ Sesli Cevap ile söyler. Sıra sonraki soruda kaldığı yerden devam eder.',
        'Doğru cevabın puanı, cevabı bulan oyuncunun takımına eklenir. Yanlış cevap ve “Bilmiyorum” bir tahmin hakkını kullanır. Sesiniz duyulmazsa hakkınız gitmez, tekrar deneyebilirsiniz.',
        'Tüm takımlar 3 tahmin hakkını kullanınca ya da 5 cevabın hepsi bulununca tur biter. Kalan cevaplar açılır ve tur puanlarıyla takım toplamları gösterilir. Tüm turlar bitince takımlar podyuma çıkar.',
      ],
      tip: 'Her açık cevabın kenarı, o cevabı bulan takımın rengindedir. Çarpan açıksa sondan bir önceki tur ×2, son tur ×3 puan değerindedir. Ses tanıma ya da eş anlamlı bir kelime kaçarsa ev sahibi “Cevap anahtarı” düğmesiyle cevapları yalnızca kendisi görüp tahtadaki sıraya dokunarak açabilir; açılan cevabın puanı sıradaki oyuncunun takımına yazılır. Ev sahibi ayrıca “Yanlış say” diyebilir ve “Son cevabı geri al” ile son cevabı geri alabilir. Soruların cevapları ve puanları gerçek bir anket değildir; eğlence için hazırlanmış tahminlerdir.',
    },
    title: 'Halk Ne Diyor?',
    description: '100 kişiye sorduk! Takımlar sırayla cevap versin, en popüler cevapları bulup puanları toplayın.',
    emoji: '📊',
    decorations: ['📊', '👨‍👩‍👧‍👦'],
    theme: 'orange',
    available: true,
    players: '2–16 oyuncu · takımlar',
    duration: POOL_TOTALS.halk + ' anket sorusu',
  },
];

export function getGame(id: string): GameDefinition {
  return games.find(g => g.id === id) ?? games[0];
}
