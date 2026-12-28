export type LingoTag = 'cocuk' | 'aile' | 'zor';
export interface LingoWord {
  word: string;
  tag: LingoTag;
}

export const TURKISH_ALPHABET = Array.from('ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ');

export function turkishUpper(text: string): string {
  return text.normalize('NFC').toLocaleUpperCase('tr-TR');
}

const cocuk = 'araba armut aslan balık balon biber bulut çadır çanta çiçek çilek çocuk çorba deniz dolap dünya ekmek fırın gitar güneş havuç havuz kayak kiraz kirpi kitap köpek köprü kulak lamba limon makas mantı meyve mısır nehir orman ördek panda pasta paten pembe pilot pizza polis prens robot roket sabah salon simit sosis tavuk tenis turta yatak yemek yeşil yılan yunus zebra bebek bilye boyun burun çatal kalem maske omlet pamuk radyo saksı şeker şapka tabak tarak teyze topaç vagon akşam bahçe böcek ceviz dalga dokuz düğme düdük fırça hamak horoz kilit kovan lokum masal müzik perde raket reçel sabun sepet soğan tahta taksi tarla tekne tohum tünel vişne yelek çimen kabak marul çörek kebap tepsi kazak palto ceket şarkı yumak pınar sahil çubuk filiz serçe yavru yanak dudak bilek paket havlu resim ıslık hafta sıcak soğuk kavun incir hurma mango nohut ayran tahin helva börek köfte sarma dolma pilav yüzme';
const aile = 'hırka kablo midye salça yufka bakla yosun çakıl çamur şahin karın göbek banyo zemin fener ampul dergi doğum alarm döner altın barış beyaz beyin bilim büyük cesur çizgi demir derin devam doğal dönem erken fazla geniş güçlü gümüş güzel hamur hayal hızlı insan iklim kahve kemik kesin kolay kutup kuzey küçük metal metre nefes organ sıfır takım tatlı temel vücut yakın yavaş yolcu zafer zaman akran anlam basit belge besin biçim bölge bütün cadde cümle çarşı çevre daire değer duygu düğün düzen eklem eşarp etraf eylem fikir fiyat giysi gölet gölge görev gövde güney güven haber halat halka hamam hasat hayat hesap hedef hücre ikram inanç işlem kabin kabuk kadın kalın kanal kapak karış kavak kayık kemer komşu konuk kömür kumaş kürek lavaş liman liste lokma manav masaj motor mumya nakit nisan nokta ortak örnek özlem parça patik pazar posta rakam ritim sabır sakal saray sayfa seçim selam sergi seyir sınıf sınır simge siyah sokak sorun sunum şafak şehir tablo tahıl tanık tarım tatil tavır teker toplu uyarı vakit vapur vergi yamaç yarış yasak yaşam yayın yedek yerli yirmi yürek zayıf adres albüm anten arena aroma asker avize bakır baraj bilge buket çağrı çanak çeşit çınar damar devir dikiş dilek evren geçit hakem iplik kafes karne kekik kibar kimya kural küvet medya metin miras motif mühür niyet plaka poşet prova pudra rapor roman sahne sakız saman satır sehpa sivri somun susam şifre şirin şölen taban tanım terim üçgen üstün vatan yankı yapıt yargı yarım yarık yayla yokuş yudum zarif zımba zinde zirve ödeme yağış hilal';
const zor = 'keten kıyma kireç kuruş lodos nakış unvan varil verim viraj yatay yemin yetki yığın zurna arşiv bronz buhar damga düşey engin erdem esnaf etken fosil gamze gizem gübre hacim hasır hisar hüner hüzün irade jeton kalıp kanıt kavim kayın keser keski kiriş koçan köken kurgu kusur kümes lehim lisan lüfer manda mecaz mevki nağme nakil nasip nazım nesil nizam nüfus nükte nüsha oğlak otlak oymak ölçüt özgün pabuç palet parke pasaj payda piyon rahle rakım ranza refah rejim resif rütbe saçak safir sahan samur sapak savcı sayaç sebat sefer semer senet serap sezgi sırça sırık soluk somut subay sumak sürgü sürüm şakak şilep tabur takoz talih tayfa tayin teğet tekil tolga torna triko tutam tutum uygar unsur urgan umman üslup vakıf varis vasat vekil vezir vizon vurgu yaban yakut yassı yavan yazgı yazıt yonga yumru zerre zümre';

export const lingoWords: LingoWord[] = (
  [['cocuk', cocuk], ['aile', aile], ['zor', zor]] as const
).flatMap(([tag, list]) => list.trim().split(/\s+/).map(word => ({
  word: turkishUpper(word),
  tag,
})));
