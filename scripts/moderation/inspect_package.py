"""只读静态检查 GKG，不反序列化 PTH 对象，不执行 ONNX、附件或预设"""

import argparse
import gzip
import hashlib
import io
import json
import math
import pickletools
import re
import stat
import tempfile
import unicodedata
import zipfile
from pathlib import Path


ROOT_FILES = {
    'card_vocab.json', 'meta_staples.json', 'knowledge_base.json',
    'hash_mapping_report.json', 'code_embeddings.npy', 'code_embeddings_idx.json',
    'code_embeddings_meta.json', 'semantic_compatibility_v1.json',
    'semantic_lookup_v1.npz', 'semantic_lookup_v1.json',
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def safe_name(name):
    require(isinstance(name, str) and 0 < len(name) <= 4096, '无效的文件名')
    require(not re.search(r'[\\:\x00-\x1f\x7f]', name), f'文件路径含禁止字符: {name!r}')
    for part in name.split('/'):
        require(part and part not in ('.', '..') and part == part.rstrip(' .'), f'文件路径不安全: {name!r}')
        require(not re.fullmatch(r'(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])', part.split('.')[0], re.I), '禁止平台保留文件名')
    return name


def unique_json(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            require(key not in result, f'JSON 键重复: {key}')
            result[key] = value
        return result
    return json.loads(raw.decode('utf-8-sig'), object_pairs_hook=pairs,
                      parse_constant=lambda value: require(False, f'JSON 含非有限数值: {value}'))


def inventory(archive, limits, max_count=None):
    entries = archive.infolist()
    require(0 < len(entries) <= (max_count or limits['memberCount']), '压缩包文件数量超出上限')
    names, total = set(), 0
    for entry in entries:
        safe_name(entry.filename)
        normalized = unicodedata.normalize('NFC', entry.filename).casefold()
        require(normalized not in names, '压缩包存在大小写或 Unicode 重名文件')
        names.add(normalized)
        mode = entry.external_attr >> 16
        require(not entry.is_dir() and stat.S_IFMT(mode) in (0, stat.S_IFREG), '压缩包包含目录、链接或特殊文件')
        require(not entry.flag_bits & 1 and entry.compress_type in (0, 8), '禁止加密或非标准压缩方式')
        require(entry.file_size <= limits['memberBytes'], '单个文件超过大小上限')
        require(entry.file_size <= max(entry.compress_size, 1) * limits['compressionRatio'], '压缩比例超过上限')
        total += entry.file_size
    require(total <= limits['expandedBytes'], '展开总大小超过上限')
    return entries


def read_limited(stream, limit):
    result = stream.read(limit + 1)
    require(len(result) <= limit, '文件超过读取上限')
    return result


def scan_pickle(raw, label):
    from picklescan.scanner import scan_pickle_bytes
    # 先自行验证完整字节流，避免第三方扫描器把无法解析的数据视为无发现
    count, end = 0, None
    for opcode, argument, offset in pickletools.genops(raw):
        count += 1
        require(count <= 2_000_000, 'Pickle 指令数量超过上限')
        require(opcode.name not in ('EXT1', 'EXT2', 'EXT4'), 'Pickle 含外部扩展注册表引用')
        if opcode.name == 'STOP':
            end = offset + 1
    require(end == len(raw), 'Pickle 缺少完整结尾或带有额外字节')
    result = scan_pickle_bytes(io.BytesIO(raw), label, multiple_pickles=False, strict=True)
    require(result.scanned_files == 1 and not result.scan_err and not result.issues_count
            and not result.infected_files and not result.suspicious_count, 'PTH 含危险、未知或无法完整扫描的对象引用')


def scan_pth(path, limits):
    require(zipfile.is_zipfile(path), '仅审核现代 ZIP 格式 PTH，旧 Pickle/Tar 请由发布者重新导出')
    with zipfile.ZipFile(path) as archive:
        entries = inventory(archive, limits)
        prefix = entries[0].filename.split('/')[0] + '/'
        has_pickle = False
        for entry in entries:
            require(entry.filename.startswith(prefix), 'PTH 顶层目录不一致')
            relative = entry.filename[len(prefix):]
            require(relative in ('data.pkl', 'byteorder', 'version', '.data/serialization_id', '.format_version', '.storage_alignment')
                    or re.fullmatch(r'data/\d+', relative), 'PTH 含额外程序、TorchScript 或未知成员')
            with archive.open(entry) as stream:
                if relative == 'data.pkl':
                    scan_pickle(read_limited(stream, limits['pickleBytes']), entry.filename)
                    has_pickle = True
                else:
                    while stream.read(1024 * 1024):
                        pass
        require(has_pickle, 'PTH 缺少 data.pkl')


def scan_npy(stream, size):
    import numpy as np
    version = np.lib.format.read_magic(stream)
    require(version in ((1, 0), (2, 0)), '不支持的 NPY 版本')
    read_header = np.lib.format.read_array_header_1_0 if version == (1, 0) else np.lib.format.read_array_header_2_0
    shape, _, dtype = read_header(stream, max_header_size=65536)
    require(not dtype.hasobject and dtype.kind in 'biufc', '语义向量含对象或非数值类型')
    require(all(isinstance(value, int) and value >= 0 for value in shape), 'NPY 形状无效')
    require(stream.tell() + math.prod(shape) * dtype.itemsize == size, 'NPY 长度与形状不一致')
    while stream.read(1024 * 1024):
        pass


def scan_onnx(path, record, root):
    import onnx
    model = onnx.load_model(path, load_external_data=False)
    require(not model.training_info, '部署模型不能附带训练图')
    expected = {f'galatea.{key}': str(record[key]) for key in (
        'model_id', 'model_prefix', 'iteration', 'model_protocol_version',
        'protocol_schema_hash', 'card_vocab_hash', 'semantic_lookup_hash')}
    metadata = {item.key: item.value for item in model.metadata_props}
    require(len(metadata) == len(model.metadata_props), 'ONNX 元数据有重复键')
    require(all(metadata.get(key) == value for key, value in expected.items()), 'ONNX 内嵌身份或协议与 GKG 清单不符')
    pending, seen = [model], 0
    while pending:
        current = pending.pop()
        seen += 1
        require(seen <= 500_000, 'ONNX 图规模超过审核上限')
        if isinstance(current, (onnx.NodeProto, onnx.FunctionProto, onnx.OperatorSetIdProto)):
            require(current.domain in ('', 'ai.onnx', 'ai.onnx.ml'), 'ONNX 含未支持的自定义运算域')
        if isinstance(current, onnx.TensorProto) and (current.external_data or current.data_location == onnx.TensorProto.EXTERNAL):
            fields = {item.key: item.value for item in current.external_data}
            require(len(fields) == len(current.external_data) and set(fields) <= {'location', 'offset', 'length', 'checksum'}, 'ONNX 外部数据参数无效')
            name = safe_name(fields.get('location', ''))
            require('/' not in name and name in record['files'] and name.endswith('.onnx.data'), 'ONNX 外部张量不在本制品声明的侧文件中')
            size = (root / name).stat().st_size
            require(re.fullmatch(r'\d+', fields.get('offset', '0')) and re.fullmatch(r'\d+', fields.get('length', str(size))), 'ONNX 外部张量范围无效')
            offset, length = int(fields.get('offset', 0)), int(fields.get('length', size))
            require(offset + length <= size, 'ONNX 外部张量超出文件范围')
        for descriptor, value in current.ListFields():
            if descriptor.message_type:
                pending.extend(value if descriptor.is_repeated else [value])
    onnx.checker.check_model(str(path), full_check=False, check_custom_domain=True)


def scan_text(path, limit, kind):
    with path.open('rb') as stream:
        raw = read_limited(stream, limit)
    text = raw.decode('utf-8-sig')
    require(not re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', text), '文本附件含二进制控制字符')
    if kind == '.json':
        unique_json(raw)
    elif kind == '.jsonl':
        for line in text.splitlines():
            if line.strip():
                unique_json(line.encode('utf-8'))
    elif kind in ('.yaml', '.yml'):
        import yaml
        # 只解析事件与安全标签，不构造 Python 对象，也不展开别名
        for event in yaml.parse(text):
            require(getattr(event, 'tag', None) in (None, 'tag:yaml.org,2002:str', 'tag:yaml.org,2002:int',
                    'tag:yaml.org,2002:float', 'tag:yaml.org,2002:bool', 'tag:yaml.org,2002:null',
                    'tag:yaml.org,2002:map', 'tag:yaml.org,2002:seq'), 'YAML 含自定义对象标签')
    elif kind == '.toml':
        import tomllib
        tomllib.loads(text)
    elif kind == '.md':
        require(not re.search(r'<\s*(script|iframe|object|embed)\b|javascript\s*:', text, re.I), '说明文档含活动内容')
    elif kind == '.ydk':
        require(all(not line.strip() or line.lstrip().startswith(('#', '!')) or line.strip().isdigit()
                    for line in text.splitlines()), 'YDK 含非卡密内容')


def inspect_vocabulary(raw, previous=None, records=(), *, bundle=False):
    value = unique_json(raw)
    reserved = {'PAD': 0, 'UNK': 1, 'HIDDEN_HAND': 2, 'HIDDEN_SZONE': 3}
    required = {'format_version', 'capacity', 'first_card_token_id', 'reserved_tokens', 'cards',
                'card_count', 'vocabulary_sha256'}
    require(isinstance(value, dict) and required <= value.keys() <= required | {'source_cdb_sha256'},
            '词表字段与 Core 格式不符')
    capacity, cards = value['capacity'], value['cards']
    require(type(value['format_version']) is int and value['format_version'] == 1
            and type(value['first_card_token_id']) is int and value['first_card_token_id'] == 10
            and value['reserved_tokens'] == reserved and all(type(i) is int for i in value['reserved_tokens'].values())
            and type(capacity) is int and 10 < capacity <= 2**53 - 1, '词表容量或保留编号无效')
    require(isinstance(cards, dict) and cards and type(value['card_count']) is int
            and value['card_count'] == len(cards) <= capacity - 10
            and all(re.fullmatch(r'[1-9][0-9]*', code) and type(token) is int for code, token in cards.items())
            and set(cards.values()) == set(range(10, 10 + len(cards))), '词表卡密或编号无效')
    if value.get('source_cdb_sha256') is not None:
        require(re.fullmatch(r'[a-f0-9]{64}', value['source_cdb_sha256']), '词表来源摘要无效')

    def mapping_hash(mapping):
        data = dict(format_version=1, capacity=capacity, first_card_token_id=10, reserved_tokens=reserved, cards=mapping)
        return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(',', ':')).encode()).hexdigest()

    digest = mapping_hash(cards)
    require(digest == value['vocabulary_sha256'], '词表映射摘要不符')
    facts = {'cardVocabHash': digest, 'capacity': capacity, 'cardCount': len(cards)}
    if value.get('source_cdb_sha256'):
        facts['sourceDatabaseSha256'] = value['source_cdb_sha256']
    # 同一个包可以含有多个不同时点的权重，逐个核对其训练词表前缀
    checked = {len(cards): digest}
    for record in records:
        count = record.get('card_vocab_card_count')
        require(type(count) is int and 0 <= count <= len(cards)
                and record.get('card_vocab_size') == capacity, '模型词表容量或卡牌数不符')
        if count not in checked:
            checked[count] = mapping_hash({code: token for code, token in cards.items() if token < 10 + count})
        require(record.get('card_vocab_hash') == checked[count], '模型训练词表与包内编号前缀不符')
    if previous:
        # 只按旧编号截取新词表，确保新增卡密插在文件中间也不会改变旧映射
        count = previous['cardCount']
        prefix = mapping_hash({code: token for code, token in cards.items() if token < 10 + count})
        require(capacity == previous['capacity'] and (count < len(cards) or (bundle and count == len(cards)))
                and prefix == previous['cardVocabHash'], '既有卡密或编号已改变，请使用新的词表分支')
        facts['prefixHash'] = prefix
    return facts


def inspect_deck(raw):
    text = raw.decode('utf-8-sig')
    require(not re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', text), 'YDK 含控制字符')
    sections = ('#main', '#extra', '!side')
    counts = dict(main=0, extra=0, side=0)
    index = -1
    for line in re.split(r'\r\n?|\n', text):
        line = line.strip()
        if line in sections:
            current = sections.index(line)
            require(current > index and (index >= 0 or current == 0), 'YDK 分区顺序无效')
            index = current
        elif line and not line.startswith('#'):
            require(index >= 0 and re.fullmatch(r'[1-9][0-9]{0,9}', line) and int(line) <= 4294967295, 'YDK 卡密无效')
            counts[sections[index][1:]] += 1
    require(counts['main'] > 0, 'YDK 主卡组为空')
    return counts


def inspect_standalone(path, request):
    resource = request['draft']['resource']
    kind = resource['kind']
    name = safe_name(resource['releases'][0]['technical']['filename'])
    require(kind in ('vocabulary', 'deck') and '/' not in name
            and name.lower().endswith('.json' if kind == 'vocabulary' else '.ydk'), '文件类型不符')
    with path.open('rb') as stream:
        raw = read_limited(stream, (16 if kind == 'vocabulary' else 1) * 1024**2)
    facts = inspect_vocabulary(raw, request.get('previous')) if kind == 'vocabulary' else inspect_deck(raw)
    sha = hashlib.sha256(raw).hexdigest()
    return {'schemaVersion': 1, 'status': 'passed', 'sha256': sha, 'sizeBytes': len(raw),
            'kind': kind, 'facts': facts, 'files': [{'path': name, 'sizeBytes': len(raw), 'sha256': sha}]}


def semantic_digest(catalog, arrays, cards):
    """按 Core 的实际槽位向量计算语义身份，兼容旧表未标注卡片编码的格式"""
    import numpy as np
    limit = len(cards) + 10
    mapping = {int(code): token for code, token in cards.items()}
    header = dict(format_version=1, card_count=len(cards), card_mapping=mapping, effect_slots=8,
                  code_dimension=arrays['code_dictionary'].shape[1],
                  public_hint_binding_format=catalog['public_hint_binding_format'])
    if 'card_feature_encoding' in catalog:
        header['card_feature_encoding'] = catalog['card_feature_encoding']
    hints = catalog['public_hint_bindings']
    require(isinstance(hints, list) and len(hints) <= 200000 and all(
        isinstance(row, list) and len(row) == 4 and all(type(x) is int for x in row)
        and 0 < row[0] <= 0xffffffff and 0 < row[1] <= 0x7fffffff and 0 <= row[2] < 8
        and row[3] in (1, 2) for row in hints) and len({r[0] for r in hints}) == len(hints), '提示绑定无效')
    header['public_hint_bindings'] = sorted(row for row in hints if row[1] in mapping)
    for name, lower, maximum in [('category', 1, 4000), ('requirement', 0, 128)]:
        labels = catalog[name+'_to_index']
        require(isinstance(labels, dict) and all(k and type(i) is int and 0 <= i < maximum for k, i in labels.items())
                and len(set(labels.values())) == len(labels), '语义分类编号无效')
        used = {int(i) for i in np.unique(arrays[name][:limit]) if i >= lower}
        header[name+'_labels'] = {key: index for key, index in labels.items() if index in used}
    digest = hashlib.sha256(json.dumps(header, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode())
    for name in ('category', 'requirement', 'setcode', 'number', 'reference', 'race', 'attribute'):
        digest.update(arrays[name].dtype.str.encode('ascii'))
        digest.update(arrays[name][:limit].tobytes(order='C'))
    digest.update(arrays['effect_mask'][:limit].tobytes(order='C'))
    for start in range(0, limit, 64):
        indices = arrays['code_index'][start:min(start+64, limit)]
        digest.update(arrays['code_dictionary'][indices].tobytes(order='C'))
    return digest.hexdigest()


def inspect_sources(root, rows, catalog, arrays, cards):
    import numpy as np
    index = unique_json((root/'code_embeddings_idx.json').read_bytes())
    dictionary = arrays['code_dictionary']
    require(isinstance(index, dict) and len(index) == len(dictionary)-1
            and all(type(i) is int for i in index.values()) and sorted(index.values()) == list(range(len(index))),
            '语义源索引与向量行数不符')
    # Core 源文件中的槽位从 1 开始，向量索引从 0 开始，编译表另保留一行空向量
    expected = np.zeros_like(arrays['code_index'])
    keys = set()
    knowledge = unique_json((root/'knowledge_base.json').read_bytes())
    for code, card in knowledge.items():
        require(code.isdigit() and isinstance(card, dict) and isinstance(card.get('effects', []), list), '知识库卡片结构无效')
        for pos, effect in enumerate(card.get('effects', []), 1):
            raw = effect.get('slot', pos)
            require(type(raw) in (str, int) and int(raw) >= 1, '知识库效果槽无效')
            slot = int(raw)-1
            if slot >= 8:
                continue
            key = f'{code}_{slot}'
            require(key in index and key not in keys, '知识库效果槽与向量索引不符')
            keys.add(key)
            if code in cards:
                expected[cards[code], slot] = index[key]+1
    require(keys == index.keys() and np.array_equal(expected, arrays['code_index']), '源索引和编译效果槽不一致')
    del knowledge
    vectors = np.load(root/'code_embeddings.npy', mmap_mode='r', allow_pickle=False)
    try:
        require(vectors.dtype.str in ('<f2','<f4') and vectors.shape == dictionary[1:].shape, '代码向量维度不符')
        for start in range(0, len(vectors), 4096):
            require(np.array_equal(vectors[start:start+4096], dictionary[1+start:1+start+4096]), '源代码向量和编译表不一致')
    finally:
        vectors._mmap.close()
    if 'code_embeddings_meta.json' in rows:
        meta = unique_json((root/'code_embeddings_meta.json').read_bytes())
        require(meta['rows'].keys() == keys and all(meta['files'][name] == rows[name]['sha256']
                for name in ('code_embeddings.npy','code_embeddings_idx.json')), '代码向量生成清单与源文件不符')
        contract = catalog.get('code_encoder_contract')
        require(not contract or all(meta[key] == contract[key] for key in ('encoder','policy')), '代码编码器声明不一致')


def inspect_semantics(root, manifest, files):
    import numpy as np
    rows = {row['path']: row for row in files}
    name = 'semantic_lookup_v1.npz'
    table = rows[name]
    require(rows['semantic_lookup_v1.json']['sizeBytes'] <= 16*1024**2 and table['sizeBytes'] <= 1024**3,
            '编译语义表或目录过大')
    catalog = unique_json((root/'semantic_lookup_v1.json').read_bytes())
    require(catalog.get('table_file') == name and catalog.get('table_size') == table['sizeBytes']
            and catalog.get('table_sha256') == table['sha256'], '编译语义表大小或文件摘要不符')
    require(catalog['format_version'] == manifest['semantic_lookup_format_version'] == 1
            and catalog.get('public_hint_binding_format') == 1 and catalog.get('card_feature_encoding', 2) == 2
            and catalog['semantic_lookup_card_count'] == manifest['card_vocab_card_count']
            and all(catalog[key] == manifest[key] for key in ('card_vocab_hash', 'card_vocab_size',
                'card_vocab_card_count', 'semantic_lookup_hash','semantic_lookup_card_count')), '语义目录、词表与清单不符')
    source = {'knowledge_base.json', 'code_embeddings.npy', 'code_embeddings_idx.json'}
    has_source = source <= rows.keys()
    require(not source.intersection(rows) or has_source, '知识库、代码向量和索引必须一起提供')
    require(has_source or not {'code_embeddings_meta.json','hash_mapping_report.json'}.intersection(rows), '缺少配套语义源文件')
    flags = dict(includes_kb=has_source, includes_code_semantics=has_source,
                 includes_staples='meta_staples.json' in rows, includes_hash_mapping='hash_mapping_report.json' in rows,
                 includes_card_vocab=True, includes_static_semantics=True)
    require(all(manifest.get(key) is value for key, value in flags.items()), '语义和资产声明不符')
    if has_source:
        if 'code_embeddings_meta.json' in rows:
            source.add('code_embeddings_meta.json')
        sources = catalog['source_files']
        require(set(sources) == source and all(sources[key]['size'] == rows[key]['sizeBytes']
                and sources[key]['sha256'] == rows[key]['sha256'] for key in source), '语义源与编译目录摘要不符')
    n = manifest['card_vocab_size']
    specs = {'category': ('<i2', 8), 'requirement': ('|i1', 16),
             'setcode': ('<i4' if 'card_feature_encoding' in catalog else '<i2', 4),
             'number': ('<f2', 4), 'reference': ('<i4', 4), 'race': ('<i2', 4), 'attribute': ('<i2', 4),
             'code_index': ('<i4', 0), 'effect_mask': ('|b1', 0)}
    expected = set(specs) | {'code_dictionary'}
    # 所有内层数组已逐项检查头部、展开大小与类型，再按 Core 的固定形状读取
    with zipfile.ZipFile(root/name) as container:
        require(all(item.compress_type == zipfile.ZIP_STORED for item in container.infolist()), '语义内层数组须为存储模式')
    with np.load(root/name, allow_pickle=False) as archive:
        require(set(archive.files) == set(catalog['arrays']) == expected, '语义表成员不完整')
        arrays = {key: archive[key] for key in expected}
    for key, array in arrays.items():
        row = catalog['arrays'][key]
        require(array.dtype.str == row['dtype'] and list(array.shape) == row['shape'], '语义数组与目录不符')
        if key in specs:
            dtype, width = specs[key]
            require(array.dtype.str == dtype and array.shape == ((n, 8, width) if width else (n, 8)), '语义数组结构不符')
    dictionary = arrays['code_dictionary']
    require(dictionary.dtype.str == '<f4' and dictionary.ndim == 2 and 1 <= dictionary.shape[0] <= n*8+1
            and 1 <= dictionary.shape[1] <= 512 and np.isfinite(dictionary).all()
            and np.isfinite(arrays['number']).all(), '语义向量无效')
    for key, low, high in [('code_index', 0, len(dictionary)), ('reference', 0, n),
                            ('category', 0, 4000), ('requirement', -1, 128)]:
        require(low <= arrays[key].min() and arrays[key].max() < high, '语义索引越界')
    vocabulary = unique_json((root/'card_vocab.json').read_bytes())
    if has_source:
        inspect_sources(root, rows, catalog, arrays, vocabulary['cards'])
    digest = semantic_digest(catalog, arrays, vocabulary['cards'])
    require(digest == manifest['semantic_lookup_hash'], '实际语义向量与语义摘要不符')
    return dict(semanticLookupHash=digest, sources=has_source, featureEncoding=catalog.get('card_feature_encoding'),
                codeDimension=dictionary.shape[1], codeRows=len(dictionary)-1)


def inspect_package(path, policy, request=None):
    limits = policy['limits']
    require(path.stat().st_size <= limits['packageBytes'], '包体超过自动审核上限')
    with path.open('rb') as stream:
        sha = hashlib.file_digest(stream, 'sha256').hexdigest()
    with tempfile.TemporaryDirectory(prefix='gkg-review-') as temporary, zipfile.ZipFile(path) as archive:
        root = Path(temporary)
        entries = inventory(archive, limits)
        names = {entry.filename for entry in entries}
        require('manifest.json' in names, '包体缺少 manifest.json')
        with archive.open('manifest.json') as stream:
            manifest = unique_json(read_limited(stream, limits['manifestBytes']))
        require(manifest.get('package_format_version') in (4, 5) and manifest.get('model_protocol_version') == 4, '仅支持 V4 协议的 GKG4/5')
        records = manifest.get('model_artifacts')
        require(isinstance(records, list) and len(records) <= 256, '缺少模型制品清单')
        resource = request and request['draft'].get('resource')
        if request:
            require(bool(resource) == (not records), '包内权重与投稿分类不符')
        if not records:
            require(manifest.get('models_included') == [] and manifest.get('model_files_included') == [],
                    '资源包不能含权重或模型侧文件')
        model_files = set()
        for record in records:
            require(record.get('format') in ('onnx', 'pytorch_checkpoint'), '未知模型格式')
            primary = safe_name(record['primary'])
            suffix = '.onnx' if record['format'] == 'onnx' else '.pth'
            require('/' not in primary and primary.endswith(suffix), '模型主文件类型不符')
            require(primary in record['files'], '模型主文件未声明')
            for name in record['files']:
                safe_name(name)
                require('/' not in name and name.endswith(('.pth', '.onnx', '.onnx.data', '.artifacts.json')), '模型文件声明中夹带其他格式')
                model_files.add(name)
        primaries = {record['primary'] for record in records}
        require(all(not name.endswith(('.pth', '.onnx')) or name in primaries for name in model_files), '存在未经模型清单声明的权重文件')
        # Core 将制品身份旁表列在包级文件清单，不重复放入每个模型记录
        sidecars = {str(Path(name).with_suffix('.artifacts.json')) for name in primaries}
        included = manifest.get('model_files_included', list(model_files))
        require(isinstance(included, list) and len(included) <= limits['memberCount'], '包级模型文件清单无效')
        require(model_files <= set(included) <= model_files | sidecars, '包级模型文件清单包含未支持的侧文件')
        model_files.update(included)
        content_rows = manifest.get('optional_content', {}).get('files', [])
        require(manifest['package_format_version'] == 5 or not content_rows, 'GKG4 不接受共享附件')
        require(manifest['package_format_version'] == 4 or content_rows, 'GKG5 缺少共享附件')
        content = {}
        for row in content_rows:
            name, category = safe_name(row['path']), row['category']
            require(category in policy['attachments'] and name == f"content/{category}/{row['relative_path']}", '附件分类与路径不符')
            require(name not in content and any(name.lower().endswith(ext) for ext in policy['attachments'][category]), '附件类型未获准或存在重复声明')
            content[name] = row
        decks = sum(row['category'] == 'decks' for row in content.values())
        branch = resource['kind'] if resource else 'vocabulary'
        if not records:
            require(branch == 'vocabulary' or (branch == 'deck' and decks), '卡组资源包至少需要一份卡组')
        required = model_files | set(content) | {'manifest.json', 'card_vocab.json', 'semantic_lookup_v1.npz', 'semantic_lookup_v1.json'}
        require(required <= names and names <= required | ROOT_FILES, '包体缺失必要文件或夹带未声明文件')
        files = []
        for entry in entries:
            name = entry.filename
            # 原始 ZIP 路径不直接用于附件落盘，避免覆盖审核器文件
            target = root / name if '/' not in name else root / f'attachment-{len(files)}'
            size, checksum = 0, hashlib.sha256()
            with archive.open(entry) as source, target.open('xb') as output:
                while chunk := source.read(1024 * 1024):
                    size += len(chunk)
                    require(size <= entry.file_size and size <= limits['memberBytes'], '解压大小超过声明')
                    checksum.update(chunk)
                    output.write(chunk)
            require(size == entry.file_size, '文件实际大小与目录不符')
            value = checksum.hexdigest()
            if name in content:
                require(content[name]['size'] == size and content[name]['sha256'] == value, '附件摘要与清单不符')
            kind = Path(name).suffix.lower()
            if name == 'card_vocab.json':
                with target.open('rb') as stream:
                    vocab = inspect_vocabulary(read_limited(stream, 16 * 1024**2),
                                               request.get('previous') if resource else None, records, bundle=True)
                require(vocab['cardVocabHash'] == manifest.get('card_vocab_hash')
                        and vocab['capacity'] == manifest.get('card_vocab_size')
                        and vocab['cardCount'] == manifest.get('card_vocab_card_count'), 'GKG 内词表与清单不符')
            elif name in content and content[name]['category'] == 'decks':
                require(size <= 1024**2, '卡组超过 1 MiB')
                inspect_deck(target.read_bytes())
            elif name == 'knowledge_base.json':
                # 与效果槽和源索引一起解析，避免重复加载大知识库
                require(size <= limits['jsonBytes'], '知识库过大')
            elif kind == '.json':
                limit = limits['manifestBytes'] if name == 'manifest.json' else limits['jsonBytes'] if name in ROOT_FILES else limits['textBytes']
                scan_text(target, limit, kind)
            elif kind == '.npy':
                with target.open('rb') as stream:
                    scan_npy(stream, size)
            elif kind == '.npz':
                with zipfile.ZipFile(target) as vectors:
                    for member in inventory(vectors, limits, 256):
                        require(member.filename.endswith('.npy') and '/' not in member.filename, 'NPZ 含非数组成员')
                        with vectors.open(member) as stream:
                            scan_npy(stream, member.file_size)
            elif name in content:
                if kind in ('.png', '.jpg', '.jpeg', '.gif', '.webp'):
                    from PIL import Image
                    Image.MAX_IMAGE_PIXELS = 20_000_000
                    with Image.open(target) as image:
                        require(image.width * image.height <= Image.MAX_IMAGE_PIXELS, '图片尺寸过大')
                        image.verify()
                elif name.lower().endswith('.jsonl.gz'):
                    with gzip.open(target, 'rb') as stream:
                        raw = read_limited(stream, limits['textBytes'])
                    for line in raw.splitlines():
                        if line.strip():
                            unique_json(line)
                elif kind.startswith('.yrp'):
                    with target.open('rb') as stream:
                        require(stream.read(3) in (b'yrp', b'YRP'), '录像缺少 YRP 标记')
                else:
                    scan_text(target, limits['textBytes'], kind)
            files.append({'path': name, 'sizeBytes': size, 'sha256': value})
        semantics = inspect_semantics(root, manifest, files)
        for record in records:
            target = root / record['primary']
            if record['format'] == 'onnx':
                scan_onnx(target, record, root)
            else:
                scan_pth(target, limits)
    return {'schemaVersion': 1, 'status': 'passed', 'sha256': sha, 'sizeBytes': path.stat().st_size,
            'checks': ['zip-inventory-crc', 'member-hashes', 'vocabulary-mapping', 'semantic-lookup', 'attachment-types', 'numpy-no-objects']
                      + (['semantic-sources'] if semantics['sources'] else [])
                      + (['onnx-static'] if any(row['format']=='onnx' for row in records) else [])
                      + (['pth-pickle-static'] if any(row['format']=='pytorch_checkpoint' for row in records) else []),
            'facts': {**vocab, **semantics, 'deckCount': decks},
            **({'kind': branch} if not records else {}),
            'files': files, 'limitations': ['No model execution or gameplay evaluation', 'No guarantee against training-data poisoning or unknown parser vulnerabilities']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('package')
    parser.add_argument('policy')
    parser.add_argument('output')
    parser.add_argument('--request')
    args = parser.parse_args()
    try:
        request = unique_json(Path(args.request).read_bytes()) if args.request else None
        if request and 'resource' in request['draft'] and not request['draft']['resource']['releases'][0]['technical'].get('packageFormat'):
            report = inspect_standalone(Path(args.package), request)
        else:
            report = inspect_package(Path(args.package), unique_json(Path(args.policy).read_bytes()), request)
    except Exception as error:
        report = {'schemaVersion': 1, 'status': 'blocked', 'error': str(error)}
    Path(args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({key: value for key, value in report.items() if key != 'files'}, ensure_ascii=True))
    raise SystemExit(0 if report['status'] == 'passed' else 1)
