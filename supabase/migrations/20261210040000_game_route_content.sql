-- Simple case folding uses the C and S mappings from Unicode 17.0.0.
-- https://www.unicode.org/Public/17.0.0/ucd/CaseFolding.txt
-- Unicode data terms: https://www.unicode.org/license.txt
create function madzone.fold_riddle_answer(p_answer text) returns text
language sql immutable strict set search_path = '' as $$
  select translate(p_answer,
    'ABCDEFGHIJKLMNOPQRSTUVWXYZµÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞĀĂĄĆĈĊČ'
    'ĎĐĒĔĖĘĚĜĞĠĢĤĦĨĪĬĮĲĴĶĹĻĽĿŁŃŅŇŊŌŎŐŒŔŖŘŚŜŞŠŢŤŦŨŪŬŮŰŲŴŶŸŹŻŽſƁƂƄƆƇƉƊƋ'
    'ƎƏƐƑƓƔƖƗƘƜƝƟƠƢƤƦƧƩƬƮƯƱƲƳƵƷƸƼǄǅǇǈǊǋǍǏǑǓǕǗǙǛǞǠǢǤǦǨǪǬǮǱǲǴǶǷǸǺǼǾȀȂȄȆ'
    'ȈȊȌȎȐȒȔȖȘȚȜȞȠȢȤȦȨȪȬȮȰȲȺȻȽȾɁɃɄɅɆɈɊɌɎͅͰͲͶͿΆΈΉΊΌΎΏΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡ'
    'ΣΤΥΦΧΨΩΪΫςϏϐϑϕϖϘϚϜϞϠϢϤϦϨϪϬϮϰϱϴϵϷϹϺϽϾϿЀЁЂЃЄЅІЇЈЉЊЋЌЍЎЏАБВГДЕЖЗИЙК'
    'ЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯѠѢѤѦѨѪѬѮѰѲѴѶѸѺѼѾҀҊҌҎҐҒҔҖҘҚҜҞҠҢҤҦҨҪҬҮҰҲҴҶҸҺҼ'
    'ҾӀӁӃӅӇӉӋӍӐӒӔӖӘӚӜӞӠӢӤӦӨӪӬӮӰӲӴӶӸӺӼӾԀԂԄԆԈԊԌԎԐԒԔԖԘԚԜԞԠԢԤԦԨԪԬԮԱԲԳԴԵԶԷ'
    'ԸԹԺԻԼԽԾԿՀՁՂՃՄՅՆՇՈՉՊՋՌՍՎՏՐՑՒՓՔՕՖႠႡႢႣႤႥႦႧႨႩႪႫႬႭႮႯႰႱႲႳႴႵႶႷႸႹႺႻႼႽႾႿჀ'
    'ჁჂჃჄჅჇჍᏸᏹᏺᏻᏼᏽᲀᲁᲂᲃᲄᲅᲆᲇᲈᲉᲐᲑᲒᲓᲔᲕᲖᲗᲘᲙᲚᲛᲜᲝᲞᲟᲠᲡᲢᲣᲤᲥᲦᲧᲨᲩᲪᲫᲬᲭᲮᲯᲰᲱᲲᲳᲴᲵᲶᲷᲸ'
    'ᲹᲺᲽᲾᲿḀḂḄḆḈḊḌḎḐḒḔḖḘḚḜḞḠḢḤḦḨḪḬḮḰḲḴḶḸḺḼḾṀṂṄṆṈṊṌṎṐṒṔṖṘṚṜṞṠṢṤṦṨṪṬṮṰṲṴ'
    'ṶṸṺṼṾẀẂẄẆẈẊẌẎẐẒẔẛẞẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼẾỀỂỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦỨỪỬỮỰỲỴỶỸỺ'
    'ỼỾἈἉἊἋἌἍἎἏἘἙἚἛἜἝἨἩἪἫἬἭἮἯἸἹἺἻἼἽἾἿὈὉὊὋὌὍὙὛὝὟὨὩὪὫὬὭὮὯᾈᾉᾊᾋᾌᾍᾎᾏᾘᾙᾚᾛᾜᾝ'
    'ᾞᾟᾨᾩᾪᾫᾬᾭᾮᾯᾸᾹᾺΆᾼιῈΈῊΉῌΐῘῙῚΊΰῨῩῪΎῬῸΌῺΏῼΩKÅℲⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫⅬⅭⅮⅯↃⒶⒷⒸⒹⒺⒻ'
    'ⒼⒽⒾⒿⓀⓁⓂⓃⓄⓅⓆⓇⓈⓉⓊⓋⓌⓍⓎⓏⰀⰁⰂⰃⰄⰅⰆⰇⰈⰉⰊⰋⰌⰍⰎⰏⰐⰑⰒⰓⰔⰕⰖⰗⰘⰙⰚⰛⰜⰝⰞⰟⰠⰡⰢⰣⰤⰥⰦⰧⰨⰩⰪⰫ'
    'ⰬⰭⰮⰯⱠⱢⱣⱤⱧⱩⱫⱭⱮⱯⱰⱲⱵⱾⱿⲀⲂⲄⲆⲈⲊⲌⲎⲐⲒⲔⲖⲘⲚⲜⲞⲠⲢⲤⲦⲨⲪⲬⲮⲰⲲⲴⲶⲸⲺⲼⲾⳀⳂⳄⳆⳈⳊⳌⳎⳐⳒⳔⳖⳘ'
    'ⳚⳜⳞⳠⳢⳫⳭⳲꙀꙂꙄꙆꙈꙊꙌꙎꙐꙒꙔꙖꙘꙚꙜꙞꙠꙢꙤꙦꙨꙪꙬꚀꚂꚄꚆꚈꚊꚌꚎꚐꚒꚔꚖꚘꚚꜢꜤꜦꜨꜪꜬꜮꜲꜴꜶꜸꜺꜼꜾꝀꝂꝄꝆꝈ'
    'ꝊꝌꝎꝐꝒꝔꝖꝘꝚꝜꝞꝠꝢꝤꝦꝨꝪꝬꝮꝹꝻꝽꝾꞀꞂꞄꞆꞋꞍꞐꞒꞖꞘꞚꞜꞞꞠꞢꞤꞦꞨꞪꞫꞬꞭꞮꞰꞱꞲꞳꞴꞶꞸꞺꞼꞾꟀꟂꟄꟅꟆꟇꟉꟋ'
    'Ꟍ꟎Ꟑ꟒꟔ꟖꟘꟚꟜꟵꭰꭱꭲꭳꭴꭵꭶꭷꭸꭹꭺꭻꭼꭽꭾꭿꮀꮁꮂꮃꮄꮅꮆꮇꮈꮉꮊꮋꮌꮍꮎꮏꮐꮑꮒꮓꮔꮕꮖꮗꮘꮙꮚꮛꮜꮝꮞꮟꮠꮡꮢꮣꮤꮥ'
    'ꮦꮧꮨꮩꮪꮫꮬꮭꮮꮯꮰꮱꮲꮳꮴꮵꮶꮷꮸꮹꮺꮻꮼꮽꮾꮿﬅＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺ𐐀𐐁𐐂𐐃𐐄𐐅𐐆𐐇𐐈𐐉𐐊'
    '𐐋𐐌𐐍𐐎𐐏𐐐𐐑𐐒𐐓𐐔𐐕𐐖𐐗𐐘𐐙𐐚𐐛𐐜𐐝𐐞𐐟𐐠𐐡𐐢𐐣𐐤𐐥𐐦𐐧𐒰𐒱𐒲𐒳𐒴𐒵𐒶𐒷𐒸𐒹𐒺𐒻𐒼𐒽𐒾𐒿𐓀𐓁𐓂𐓃𐓄𐓅𐓆𐓇𐓈𐓉𐓊𐓋𐓌𐓍𐓎𐓏𐓐𐓑𐓒'
    '𐓓𐕰𐕱𐕲𐕳𐕴𐕵𐕶𐕷𐕸𐕹𐕺𐕼𐕽𐕾𐕿𐖀𐖁𐖂𐖃𐖄𐖅𐖆𐖇𐖈𐖉𐖊𐖌𐖍𐖎𐖏𐖐𐖑𐖒𐖔𐖕𐲀𐲁𐲂𐲃𐲄𐲅𐲆𐲇𐲈𐲉𐲊𐲋𐲌𐲍𐲎𐲏𐲐𐲑𐲒𐲓𐲔𐲕𐲖𐲗𐲘𐲙𐲚𐲛'
    '𐲜𐲝𐲞𐲟𐲠𐲡𐲢𐲣𐲤𐲥𐲦𐲧𐲨𐲩𐲪𐲫𐲬𐲭𐲮𐲯𐲰𐲱𐲲𐵐𐵑𐵒𐵓𐵔𐵕𐵖𐵗𐵘𐵙𐵚𐵛𐵜𐵝𐵞𐵟𐵠𐵡𐵢𐵣𐵤𐵥𑢠𑢡𑢢𑢣𑢤𑢥𑢦𑢧𑢨𑢩𑢪𑢫𑢬𑢭𑢮𑢯𑢰𑢱𑢲'
    '𑢳𑢴𑢵𑢶𑢷𑢸𑢹𑢺𑢻𑢼𑢽𑢾𑢿𖹀𖹁𖹂𖹃𖹄𖹅𖹆𖹇𖹈𖹉𖹊𖹋𖹌𖹍𖹎𖹏𖹐𖹑𖹒𖹓𖹔𖹕𖹖𖹗𖹘𖹙𖹚𖹛𖹜𖹝𖹞𖹟𖺠𖺡𖺢𖺣𖺤𖺥𖺦𖺧𖺨𖺩𖺪𖺫𖺬𖺭𖺮𖺯𖺰𖺱𖺲'
    '𖺳𖺴𖺵𖺶𖺷𖺸𞤀𞤁𞤂𞤃𞤄𞤅𞤆𞤇𞤈𞤉𞤊𞤋𞤌𞤍𞤎𞤏𞤐𞤑𞤒𞤓𞤔𞤕𞤖𞤗𞤘𞤙𞤚𞤛𞤜𞤝𞤞𞤟𞤠𞤡',
    'abcdefghijklmnopqrstuvwxyzμàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþāăąćĉċč'
    'ďđēĕėęěĝğġģĥħĩīĭįĳĵķĺļľŀłńņňŋōŏőœŕŗřśŝşšţťŧũūŭůűųŵŷÿźżžsɓƃƅɔƈɖɗƌ'
    'ǝəɛƒɠɣɩɨƙɯɲɵơƣƥʀƨʃƭʈưʊʋƴƶʒƹƽǆǆǉǉǌǌǎǐǒǔǖǘǚǜǟǡǣǥǧǩǫǭǯǳǳǵƕƿǹǻǽǿȁȃȅȇ'
    'ȉȋȍȏȑȓȕȗșțȝȟƞȣȥȧȩȫȭȯȱȳⱥȼƚⱦɂƀʉʌɇɉɋɍɏιͱͳͷϳάέήίόύώαβγδεζηθικλμνξοπρ'
    'στυφχψωϊϋσϗβθφπϙϛϝϟϡϣϥϧϩϫϭϯκρθεϸϲϻͻͼͽѐёђѓєѕіїјљњћќѝўџабвгдежзийк'
    'лмнопрстуфхцчшщъыьэюяѡѣѥѧѩѫѭѯѱѳѵѷѹѻѽѿҁҋҍҏґғҕҗҙқҝҟҡңҥҧҩҫҭүұҳҵҷҹһҽ'
    'ҿӏӂӄӆӈӊӌӎӑӓӕӗәӛӝӟӡӣӥӧөӫӭӯӱӳӵӷӹӻӽӿԁԃԅԇԉԋԍԏԑԓԕԗԙԛԝԟԡԣԥԧԩԫԭԯաբգդեզէ'
    'ըթժիլխծկհձղճմյնշոչպջռսվտրցւփքօֆⴀⴁⴂⴃⴄⴅⴆⴇⴈⴉⴊⴋⴌⴍⴎⴏⴐⴑⴒⴓⴔⴕⴖⴗⴘⴙⴚⴛⴜⴝⴞⴟⴠ'
    'ⴡⴢⴣⴤⴥⴧⴭᏰᏱᏲᏳᏴᏵвдосттъѣꙋᲊაბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰჱჲჳჴჵჶჷჸ'
    'ჹჺჽჾჿḁḃḅḇḉḋḍḏḑḓḕḗḙḛḝḟḡḣḥḧḩḫḭḯḱḳḵḷḹḻḽḿṁṃṅṇṉṋṍṏṑṓṕṗṙṛṝṟṡṣṥṧṩṫṭṯṱṳṵ'
    'ṷṹṻṽṿẁẃẅẇẉẋẍẏẑẓẕṡßạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹỻ'
    'ỽỿἀἁἂἃἄἅἆἇἐἑἒἓἔἕἠἡἢἣἤἥἦἧἰἱἲἳἴἵἶἷὀὁὂὃὄὅὑὓὕὗὠὡὢὣὤὥὦὧᾀᾁᾂᾃᾄᾅᾆᾇᾐᾑᾒᾓᾔᾕ'
    'ᾖᾗᾠᾡᾢᾣᾤᾥᾦᾧᾰᾱὰάᾳιὲέὴήῃΐῐῑὶίΰῠῡὺύῥὸόὼώῳωkåⅎⅰⅱⅲⅳⅴⅵⅶⅷⅸⅹⅺⅻⅼⅽⅾⅿↄⓐⓑⓒⓓⓔⓕ'
    'ⓖⓗⓘⓙⓚⓛⓜⓝⓞⓟⓠⓡⓢⓣⓤⓥⓦⓧⓨⓩⰰⰱⰲⰳⰴⰵⰶⰷⰸⰹⰺⰻⰼⰽⰾⰿⱀⱁⱂⱃⱄⱅⱆⱇⱈⱉⱊⱋⱌⱍⱎⱏⱐⱑⱒⱓⱔⱕⱖⱗⱘⱙⱚⱛ'
    'ⱜⱝⱞⱟⱡɫᵽɽⱨⱪⱬɑɱɐɒⱳⱶȿɀⲁⲃⲅⲇⲉⲋⲍⲏⲑⲓⲕⲗⲙⲛⲝⲟⲡⲣⲥⲧⲩⲫⲭⲯⲱⲳⲵⲷⲹⲻⲽⲿⳁⳃⳅⳇⳉⳋⳍⳏⳑⳓⳕⳗⳙ'
    'ⳛⳝⳟⳡⳣⳬⳮⳳꙁꙃꙅꙇꙉꙋꙍꙏꙑꙓꙕꙗꙙꙛꙝꙟꙡꙣꙥꙧꙩꙫꙭꚁꚃꚅꚇꚉꚋꚍꚏꚑꚓꚕꚗꚙꚛꜣꜥꜧꜩꜫꜭꜯꜳꜵꜷꜹꜻꜽꜿꝁꝃꝅꝇꝉ'
    'ꝋꝍꝏꝑꝓꝕꝗꝙꝛꝝꝟꝡꝣꝥꝧꝩꝫꝭꝯꝺꝼᵹꝿꞁꞃꞅꞇꞌɥꞑꞓꞗꞙꞛꞝꞟꞡꞣꞥꞧꞩɦɜɡɬɪʞʇʝꭓꞵꞷꞹꞻꞽꞿꟁꟃꞔʂᶎꟈꟊɤ'
    'ꟍ꟏ꟑꟓꟕꟗꟙꟛƛꟶᎠᎡᎢᎣᎤᎥᎦᎧᎨᎩᎪᎫᎬᎭᎮᎯᎰᎱᎲᎳᎴᎵᎶᎷᎸᎹᎺᎻᎼᎽᎾᎿᏀᏁᏂᏃᏄᏅᏆᏇᏈᏉᏊᏋᏌᏍᏎᏏᏐᏑᏒᏓᏔᏕ'
    'ᏖᏗᏘᏙᏚᏛᏜᏝᏞᏟᏠᏡᏢᏣᏤᏥᏦᏧᏨᏩᏪᏫᏬᏭᏮᏯﬆａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ𐐨𐐩𐐪𐐫𐐬𐐭𐐮𐐯𐐰𐐱𐐲'
    '𐐳𐐴𐐵𐐶𐐷𐐸𐐹𐐺𐐻𐐼𐐽𐐾𐐿𐑀𐑁𐑂𐑃𐑄𐑅𐑆𐑇𐑈𐑉𐑊𐑋𐑌𐑍𐑎𐑏𐓘𐓙𐓚𐓛𐓜𐓝𐓞𐓟𐓠𐓡𐓢𐓣𐓤𐓥𐓦𐓧𐓨𐓩𐓪𐓫𐓬𐓭𐓮𐓯𐓰𐓱𐓲𐓳𐓴𐓵𐓶𐓷𐓸𐓹𐓺'
    '𐓻𐖗𐖘𐖙𐖚𐖛𐖜𐖝𐖞𐖟𐖠𐖡𐖣𐖤𐖥𐖦𐖧𐖨𐖩𐖪𐖫𐖬𐖭𐖮𐖯𐖰𐖱𐖳𐖴𐖵𐖶𐖷𐖸𐖹𐖻𐖼𐳀𐳁𐳂𐳃𐳄𐳅𐳆𐳇𐳈𐳉𐳊𐳋𐳌𐳍𐳎𐳏𐳐𐳑𐳒𐳓𐳔𐳕𐳖𐳗𐳘𐳙𐳚𐳛'
    '𐳜𐳝𐳞𐳟𐳠𐳡𐳢𐳣𐳤𐳥𐳦𐳧𐳨𐳩𐳪𐳫𐳬𐳭𐳮𐳯𐳰𐳱𐳲𐵰𐵱𐵲𐵳𐵴𐵵𐵶𐵷𐵸𐵹𐵺𐵻𐵼𐵽𐵾𐵿𐶀𐶁𐶂𐶃𐶄𐶅𑣀𑣁𑣂𑣃𑣄𑣅𑣆𑣇𑣈𑣉𑣊𑣋𑣌𑣍𑣎𑣏𑣐𑣑𑣒'
    '𑣓𑣔𑣕𑣖𑣗𑣘𑣙𑣚𑣛𑣜𑣝𑣞𑣟𖹠𖹡𖹢𖹣𖹤𖹥𖹦𖹧𖹨𖹩𖹪𖹫𖹬𖹭𖹮𖹯𖹰𖹱𖹲𖹳𖹴𖹵𖹶𖹷𖹸𖹹𖹺𖹻𖹼𖹽𖹾𖹿𖺻𖺼𖺽𖺾𖺿𖻀𖻁𖻂𖻃𖻄𖻅𖻆𖻇𖻈𖻉𖻊𖻋𖻌𖻍'
    '𖻎𖻏𖻐𖻑𖻒𖻓𞤢𞤣𞤤𞤥𞤦𞤧𞤨𞤩𞤪𞤫𞤬𞤭𞤮𞤯𞤰𞤱𞤲𞤳𞤴𞤵𞤶𞤷𞤸𞤹𞤺𞤻𞤼𞤽𞤾𞤿𞥀𞥁𞥂𞥃');
$$;

create function madzone.has_riddle_answer_text(p_answer text) returns boolean
language sql immutable strict set search_path = '' as $$
  select btrim(p_answer, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
$$;

create function madzone.game_map_url_valid(p_url text, p_provider text) returns boolean
language sql immutable strict set search_path = '' as $$
  select char_length(p_url) <= 2000 and strpos(p_url, chr(92)) = 0 and p_url !~ '[[:space:][:cntrl:]]'
    and case p_provider
      when 'gis' then p_url ~* '^https://(2gis\.(ru|com)|go\.2gis\.com)([/#?]|$)'
      when 'yandex' then p_url ~* '^https://(yandex\.(ru|com|kz)|ya\.ru)/(maps|navi|-)([/#?]|$)'
      else false end;
$$;

alter table madzone.game_routes add column intro text check (char_length(intro) <= 2500);
alter table madzone.game_stage_points
  add column exact_answers text[],
  add column map_links jsonb;

alter table madzone.game_media drop constraint game_media_slot_check;
alter table madzone.game_media add constraint game_media_slot_check
  check (slot in ('task', 'riddle', 'hint') or (slot = 'intro' and stage_id = draft_id));

create function madzone.builder_intro_media(p_draft uuid, p_asset jsonb) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  medium uuid;
begin
  if p_asset is null or p_asset = 'null'::jsonb then return null; end if;
  select m.id into medium from madzone.game_media m
  where m.id = case when p_asset->>'id' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
    then (p_asset->>'id')::uuid end
    and m.draft_id = p_draft and m.stage_id = p_draft and m.slot = 'intro'
    and m.mime = p_asset->>'mime' and to_jsonb(m.bytes) = p_asset->'bytes' and m.ready;
  if not found then raise exception 'builder_invalid_media'; end if;
  return medium;
end;
$$;

create function madzone.validate_draft_intro_media() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform madzone.builder_intro_media(new.id, new.payload->'introMedia');
  return new;
end;
$$;

create trigger validate_draft_intro_media before update of payload on madzone.game_drafts
for each row execute function madzone.validate_draft_intro_media();

create function madzone.store_game_route_content(p_game uuid, p_draft uuid, p_payload jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  stage jsonb;
  stage_number smallint;
  variants text[];
  gis text;
  yandex text;
  medium uuid := madzone.builder_intro_media(p_draft, p_payload->'introMedia');
begin
  if jsonb_typeof(p_payload->'intro') not in ('string', 'null') or char_length(p_payload->>'intro') > 2500 then
    raise exception 'builder_invalid_intro';
  end if;
  update madzone.game_routes set intro = nullif(btrim(p_payload->>'intro', E' \t\r\n'), '') where game_id = p_game;
  if medium is not null then
    insert into madzone.stage_media (game_id, position, slot, medium)
    select p_game, min(position), 'intro', medium from madzone.game_stages where game_id = p_game;
  end if;

  for stage, stage_number in
    select item.value, item.ordinality from jsonb_array_elements(p_payload->'stages') with ordinality item
  loop
    gis := nullif(btrim(stage->>'gisUrl', E' \t\r\n'), '');
    yandex := nullif(btrim(stage->>'yandexUrl', E' \t\r\n'), '');
    if jsonb_typeof(stage->'gisUrl') not in ('string', 'null')
      or jsonb_typeof(stage->'yandexUrl') not in ('string', 'null')
      or not madzone.game_map_url_valid(gis, 'gis') or not madzone.game_map_url_valid(yandex, 'yandex')
      or ((gis is not null or yandex is not null) and not exists (
        select 1 from madzone.game_stage_points p where p.game_id = p_game and p.stage_position = stage_number
      ))
    then
      raise exception 'builder_invalid_point' using detail = stage_number::text;
    end if;

    variants := array(select value from jsonb_array_elements_text(coalesce(nullif(stage->'answers', 'null'), '[]'))
      where madzone.has_riddle_answer_text(value));
    if exists (select 1 from madzone.game_stage_points p
      where p.game_id = p_game and p.stage_position = stage_number and p.riddle is not null)
      and (cardinality(variants) = 0 or exists (
        select 1 from unnest(variants) as answer(value)
        where char_length(value) > 120 or strpos(value, chr(10)) > 0 or strpos(value, chr(13)) > 0
      ) or (select count(distinct madzone.fold_riddle_answer(value) collate "C") from unnest(variants) as answer(value)) <> cardinality(variants))
    then
      raise exception 'builder_invalid_riddle' using detail = stage_number::text;
    end if;

    update madzone.game_stage_points set
      map_links = jsonb_build_object('gis', gis, 'yandex', yandex),
      exact_answers = case when riddle is not null then variants end
    where game_id = p_game and stage_position = stage_number;
  end loop;
end;
$$;

revoke all on function madzone.fold_riddle_answer(text), madzone.has_riddle_answer_text(text),
  madzone.game_map_url_valid(text, text), madzone.builder_intro_media(uuid, jsonb), madzone.validate_draft_intro_media(),
  madzone.store_game_route_content(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function madzone.submit_game_review(p_draft uuid, p_version integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item madzone.game_drafts := madzone.lock_game_builder_draft(p_draft);
  game uuid;
begin
  if item.game_id is not null then return item.game_id; end if;
  game := madzone.compile_game_builder(p_draft, p_version);
  perform madzone.store_game_route_content(game, item.id, item.payload);
  update madzone.games set published = false where id = game;
  delete from madzone.game_operators where game_id = game;
  update madzone.game_drafts set review_state = 'pending', review_note = null where id = p_draft;
  insert into madzone.platform_moderation_log (request_id, actor_id, subject_id, subject, action)
    values (gen_random_uuid(), item.author_id, item.id, coalesce(item.payload->>'title', ''), 'game_submitted');
  return game;
end;
$$;

create function madzone.game_room_route_content(p_game uuid, p_snapshot jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  stage_number smallint;
  intro_text text;
  maps jsonb;
  opened_riddle boolean := false;
begin
  if jsonb_typeof(p_snapshot->'stage') is distinct from 'object' then return p_snapshot; end if;
  stage_number := (p_snapshot->'stage'->>'position')::smallint;
  if jsonb_typeof(p_snapshot->'stage'->'point') = 'object' then
    select p.map_links, p.riddle is not null into maps, opened_riddle from madzone.game_stage_points p
      where p.game_id = p_game and p.stage_position = stage_number;
    if maps is not null then p_snapshot := jsonb_set(p_snapshot, '{stage,point,maps}', maps); end if;
  end if;
  if opened_riddle then return p_snapshot; end if;
  select r.intro into intro_text from madzone.game_routes r
    where r.game_id = p_game and stage_number = (
      select min(s.position) from madzone.game_stages s where s.game_id = p_game
    );
  if intro_text is not null then
    p_snapshot := jsonb_set(p_snapshot, '{stage,intro}', to_jsonb(intro_text));
  end if;
  if exists (select 1 from madzone.stage_media s where s.game_id = p_game and s.position = stage_number and s.slot = 'intro')
  then p_snapshot := jsonb_set(p_snapshot, '{stage,hasIntroMedia}', 'true'::jsonb); end if;
  return p_snapshot;
end;
$$;

revoke all on function madzone.game_room_route_content(uuid, jsonb) from public, anon, authenticated;

create or replace function public.game_media_room(game uuid, stage integer, purpose text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with access as (select madzone.game_room(game) -> 'stage' as current_stage)
  select jsonb_build_object('id', m.id, 'mime', m.mime, 'bytes', m.bytes)
  from access r
  join madzone.stage_media s on s.game_id = game and s.position = stage and s.slot = purpose
  join madzone.game_media m on m.id = s.medium and m.ready
  where (r.current_stage ->> 'position')::integer = stage and case purpose
    when 'intro' then r.current_stage->'hasIntroMedia' = 'true'::jsonb
    when 'riddle' then r.current_stage->>'riddle' is not null
    when 'task' then r.current_stage->>'riddle' is null
    when 'hint' then r.current_stage->>'hint' is not null
    else false end;
$$;

create or replace function madzone.game_room(p_game uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when room.snapshot is null then null else madzone.game_room_route_content(p_game, room.snapshot) ||
    jsonb_build_object('runPhase', clock.phase, 'timeAdjustment', coalesce(adjustment.seconds, 0), 'incident', notice.payload)
    || case when sanction.team_id is not null then
      jsonb_build_object('phase', 'disqualified', 'stage', null, 'disqualificationReason', sanction.reason)
      else '{}'::jsonb end end
  from madzone.game_starters member
  cross join lateral (select madzone.game_room_before_incidents(p_game) as snapshot) room
  join lateral madzone.game_clock(p_game, statement_timestamp()) clock on true
  left join madzone.game_disqualifications sanction on sanction.game_id = member.game_id and sanction.team_id = member.team_id
  left join madzone.game_time_adjustments adjustment on adjustment.game_id = member.game_id and adjustment.team_id = member.team_id
  left join lateral (
    select jsonb_build_object('kind', a.kind, 'stage', a.stage_position, 'reason', a.message) payload
    from madzone.game_audit_events a
    where a.game_id = member.game_id and ((a.team_id = member.team_id and a.kind in ('incident_unlock', 'incident_skip', 'incident_reinstate'))
      or (a.team_id is null and a.kind = 'incident_skip'))
    order by a.occurred_at desc, a.id desc limit 1
  ) notice on true
  where member.game_id = p_game and member.player_id = (select auth.uid());
$$;

create or replace function madzone.submit_game_room_riddle_before_incidents(p_game uuid, p_stage integer, p_answer text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_team uuid;
  clock record;
  checked_at timestamptz;
  progress madzone.room_progress;
  point madzone.game_stage_points;
  first_stage smallint;
  normalized text;
begin
  perform madzone.require_player_profile();
  select s.team_id into actor_team
  from madzone.game_starters s
  join madzone.games g on g.id = s.game_id and g.published
  where s.game_id = p_game and s.player_id = actor;
  if actor_team is null then return 'forbidden'; end if;
  if p_answer is null or char_length(p_answer) > 120 or not madzone.has_riddle_answer_text(p_answer) then return 'format'; end if;
  normalized := madzone.normalize_game_riddle_answer(p_answer);
  if normalized = '' then return 'format'; end if;

  perform 1 from madzone.game_routes where game_id = p_game for share;
  if not found then return 'forbidden'; end if;
  select * into clock from madzone.game_clock(p_game, clock_timestamp());
  if not found then return 'forbidden'; end if;
  if clock.phase = 'waiting' then return 'waiting'; end if;
  if clock.phase = 'paused' then return 'paused'; end if;
  if clock.phase in ('expired', 'stopped') then return 'ended'; end if;

  select min(s.position) into first_stage from madzone.game_stages s where s.game_id = p_game;
  if first_stage is null then return 'forbidden'; end if;
  if not madzone.take_room_attempt(p_game, actor) then return 'rate_limited'; end if;

  insert into madzone.room_progress (game_id, team_id, stage_position, stage_started_at)
    values (p_game, actor_team, first_stage, clock.started_at) on conflict (game_id, team_id) do nothing;
  select * into progress from madzone.room_progress p
    where p.game_id = p_game and p.team_id = actor_team for update;
  checked_at := clock_timestamp();
  select * into clock from madzone.game_clock(p_game, checked_at);
  if not found then return 'forbidden'; end if;
  if progress.finished_at is not null or clock.phase in ('expired', 'stopped') then return 'ended'; end if;
  if p_stage is distinct from progress.stage_position then return 'stage_changed'; end if;

  select * into point from madzone.game_stage_points p
    where p.game_id = p_game and p.stage_position = p_stage and p.riddle is not null;
  if not found then return 'stage_changed'; end if;
  if exists (select 1 from madzone.room_riddle_solves s
      where s.game_id = p_game and s.team_id = actor_team and s.stage_position = p_stage) then
    return 'riddle_solved';
  end if;
  if not exists (select 1 from unnest(coalesce(point.exact_answers, point.riddle_answers)) as answers(answer)
      where case when point.exact_answers is null then madzone.normalize_game_riddle_answer(answer) = normalized
        else madzone.fold_riddle_answer(answer) collate "C" = madzone.fold_riddle_answer(p_answer) collate "C" end) then
    perform madzone.record_game_audit(p_game, 'riddle_incorrect', actor_team, actor, p_stage, checked_at);
    return 'incorrect';
  end if;

  insert into madzone.room_riddle_solves (game_id, team_id, stage_position, player_id, solved_at)
    values (p_game, actor_team, p_stage, actor, checked_at);
  update madzone.room_progress set revision = revision + 1
    where game_id = p_game and team_id = actor_team;
  perform madzone.record_game_audit(p_game, 'riddle_solved', actor_team, actor, p_stage, checked_at);
  return 'point_opened';
end;
$$;
