#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <iomanip>
#include <map>
#include <memory>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include <rapidxml.hpp>

#include <dust3d/animation/animation_catalog.h>
#include <dust3d/animation/animation_generator.h>
#include <dust3d/animation/sound_event_detector.h>
#include <dust3d/animation/sound_generator.h>
#include <dust3d/base/color.h>
#include <dust3d/base/ds3_file.h>
#include <dust3d/base/matrix4x4.h>
#include <dust3d/base/object.h>
#include <dust3d/base/snapshot.h>
#include <dust3d/base/snapshot_xml.h>
#include <dust3d/base/string.h>
#include <dust3d/mesh/mesh_generator.h>
#include <dust3d/rig/rig_generator.h>
#include <dust3d/uv/surface_paint.h>

#ifdef __EMSCRIPTEN__
#include <emscripten/bind.h>
#include <emscripten/val.h>
#endif

namespace {

bool parseRigXml(const std::string& xmlText, dust3d::RigStructure& outRig)
{
    if (xmlText.empty())
        return false;
    std::vector<char> buf(xmlText.begin(), xmlText.end());
    buf.push_back('\0');
    try {
        rapidxml::xml_document<> doc;
        doc.parse<0>(buf.data());
        auto* rigNode = doc.first_node("rig");
        if (!rigNode)
            return false;
        outRig = dust3d::RigStructure();
        if (auto* attr = rigNode->first_attribute("type"))
            outRig.type = attr->value();
        if (auto* desc = rigNode->first_node("description"))
            outRig.description = desc->value();
        for (auto* boneEl = rigNode->first_node("bone"); boneEl; boneEl = boneEl->next_sibling("bone")) {
            dust3d::RigNode bone;
            if (auto* a = boneEl->first_attribute("name"))
                bone.name = a->value();
            if (auto* a = boneEl->first_attribute("parent"))
                bone.parent = a->value();
            if (auto* posEl = boneEl->first_node("position")) {
                if (auto* a = posEl->first_attribute("x")) bone.posX = std::strtof(a->value(), nullptr);
                if (auto* a = posEl->first_attribute("y")) bone.posY = std::strtof(a->value(), nullptr);
                if (auto* a = posEl->first_attribute("z")) bone.posZ = std::strtof(a->value(), nullptr);
            }
            if (auto* endEl = boneEl->first_node("endPosition")) {
                if (auto* a = endEl->first_attribute("x")) bone.endX = std::strtof(a->value(), nullptr);
                if (auto* a = endEl->first_attribute("y")) bone.endY = std::strtof(a->value(), nullptr);
                if (auto* a = endEl->first_attribute("z")) bone.endZ = std::strtof(a->value(), nullptr);
            }
            if (auto* capEl = boneEl->first_node("capsule")) {
                if (auto* a = capEl->first_attribute("radius")) bone.capsuleRadius = std::strtof(a->value(), nullptr);
            }
            outRig.bones.push_back(std::move(bone));
        }
        return !outRig.bones.empty();
    } catch (...) {
        return false;
    }
}

} // namespace

class Dust3DEngine {
public:
    Dust3DEngine() = default;

    void resetCache()
    {
        m_cacheContext = std::make_unique<dust3d::MeshGenerator::GeneratedCacheContext>();
    }

#ifdef __EMSCRIPTEN__
    void setImportedModel(const std::string& modelId,
        emscripten::val positionsVal,
        emscripten::val normalsVal,
        emscripten::val indicesVal,
        emscripten::val colorsVal)
    {
        auto positions = emscripten::convertJSArrayToNumberVector<float>(positionsVal);
        auto normals = emscripten::convertJSArrayToNumberVector<float>(normalsVal);
        auto indices = emscripten::convertJSArrayToNumberVector<uint32_t>(indicesVal);
        auto colors = emscripten::convertJSArrayToNumberVector<float>(colorsVal);

        dust3d::MeshGenerator::ImportedModelData data;
        const size_t vCount = positions.size() / 3;
        data.vertices.reserve(vCount);
        for (size_t i = 0; i < vCount; ++i) {
            data.vertices.emplace_back(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
        }
        if (normals.size() >= vCount * 3) {
            data.vertexNormals.reserve(vCount);
            for (size_t i = 0; i < vCount; ++i) {
                data.vertexNormals.emplace_back(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
            }
        }
        if (colors.size() >= vCount * 3) {
            data.vertexColors.reserve(vCount);
            for (size_t i = 0; i < vCount; ++i) {
                data.vertexColors.emplace_back(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
            }
        }
        const size_t tCount = indices.size() / 3;
        data.faces.reserve(tCount);
        for (size_t t = 0; t < tCount; ++t) {
            uint32_t i0 = indices[t * 3];
            uint32_t i1 = indices[t * 3 + 1];
            uint32_t i2 = indices[t * 3 + 2];
            if (i0 < vCount && i1 < vCount && i2 < vCount) {
                data.faces.push_back({ i0, i1, i2 });
            }
        }
        m_importedModels[modelId] = std::move(data);
    }

    void removeImportedModel(const std::string& modelId)
    {
        m_importedModels.erase(modelId);
    }

    void clearImportedModels()
    {
        m_importedModels.clear();
    }

    emscripten::val generate(const std::string& xmlString,
        const std::string& rigXmlString,
        bool applyPaintedShading)
    {
        using emscripten::val;
        auto t0 = std::chrono::steady_clock::now();

        val result = val::object();
        result.set("success", false);

        if (xmlString.empty()) {
            result.set("error", std::string("Empty XML"));
            return result;
        }

        if (!m_cacheContext) {
            m_cacheContext = std::make_unique<dust3d::MeshGenerator::GeneratedCacheContext>();
        }

        auto* snapshot = new dust3d::Snapshot();
        std::vector<char> xmlBuf(xmlString.begin(), xmlString.end());
        xmlBuf.push_back('\0');
        dust3d::loadSnapshotFromXmlString(snapshot, xmlBuf.data());

        // Keep a copy of the snapshot for RigGenerator (MeshGenerator owns `snapshot`)
        dust3d::Snapshot snapshotCopy = *snapshot;

        dust3d::MeshGenerator generator(snapshot);
        generator.setGeneratedCacheContext(m_cacheContext.get());
        if (!m_importedModels.empty()) {
            auto importedCopy = m_importedModels;
            generator.setImportedModelData(std::move(importedCopy));
        }
        generator.generate();

        std::unique_ptr<dust3d::Object> object(generator.takeObject());
        if (!object || object->vertices.empty() || object->triangles.empty()) {
            m_lastObject.reset();
            m_hasRig = false;
            m_lastRig = dust3d::RigStructure();
            m_lastInverseBindMatrices.clear();
            result.set("success", true);
            result.set("empty", true);
            result.set("vertexCount", 0);
            result.set("triangleCount", 0);
            result.set("quadCount", 0);
            result.set("hasRig", false);
            return result;
        }

        // Optional Rigging
        m_hasRig = false;
        m_lastRig = dust3d::RigStructure();
        m_lastInverseBindMatrices.clear();
        std::string rigError;

        if (!rigXmlString.empty()) {
            dust3d::RigStructure templateRig;
            if (parseRigXml(rigXmlString, templateRig)) {
                auto headEyelidsIt = snapshotCopy.canvas.find("headHasEyelids");
                if (headEyelidsIt != snapshotCopy.canvas.end() && dust3d::String::isTrue(headEyelidsIt->second)) {
                    templateRig.headHasEyelids = true;
                }
                dust3d::RigGenerator rigGen;
                dust3d::RigStructure actualRig;
                if (rigGen.generateRig(&snapshotCopy, templateRig, actualRig)) {
                    rigGen.applyRigBindings(object.get(), &snapshotCopy, &actualRig);
                    if (actualRig.headHasEyelids) {
                        rigGen.generateEyelidBones(object.get(), &snapshotCopy, actualRig);
                    }
                    if (rigGen.computeBoneInverseBindMatrices(actualRig, m_lastInverseBindMatrices)) {
                        m_lastRig = actualRig;
                        m_hasRig = true;
                    } else {
                        rigError = rigGen.getErrorMessage();
                    }
                } else {
                    rigError = rigGen.getErrorMessage();
                }
            }
        }

        // Map bone names to indices for skinning buffers
        std::unordered_map<std::string, uint16_t> boneIndexMap;
        for (size_t i = 0; i < m_lastRig.bones.size(); ++i) {
            boneIndexMap[m_lastRig.bones[i].name] = static_cast<uint16_t>(i);
        }

        // Optional paint strokes & vertex occlusion shading (bakedShade)
        std::vector<dust3d::Color> finalVertexColors = object->vertexColors;
        if (finalVertexColors.size() != object->vertices.size()) {
            finalVertexColors.assign(object->vertices.size(), dust3d::Color::createWhite());
        }

        if (!object->paintStrokes.empty()) {
            std::vector<dust3d::SurfacePaint> paints;
            paints.reserve(object->paintStrokes.size());
            for (const auto& stroke : object->paintStrokes) {
                paints.emplace_back(stroke);
            }
            for (size_t vi = 0; vi < object->vertices.size(); ++vi) {
                const auto& pos = object->vertices[vi];
                dust3d::Color c = finalVertexColors[vi];
                for (const auto& paint : paints) {
                    c = paint.colorAt(c, pos, 0.004);
                }
                finalVertexColors[vi] = c;
            }
        }

        std::vector<double> vertexOcclusion;
        if (applyPaintedShading && !object->triangles.empty()) {
            vertexOcclusion = dust3d::computeVertexOcclusion(object->vertices, object->triangles);
        }

        // Expand per-triangle-corner buffers so smooth + sharp shading matches Dust3D identically
        const size_t triCount = object->triangles.size();
        const size_t cornerCount = triCount * 3;
        m_positions.resize(cornerCount * 3);
        m_normals.resize(cornerCount * 3);
        m_colors.resize(cornerCount * 3);
        m_skinIndices.assign(cornerCount * 4, 0);
        m_skinWeights.assign(cornerCount * 4, 0.0f);

        const auto* triVertNormals = object->triangleVertexNormals();
        const bool hasBoneBindings = m_hasRig && object->vertexBone1.size() == object->vertices.size();

        auto writeBone = [&](size_t cornerIdx, size_t slot, const std::vector<std::pair<std::string, float>>& vec, size_t vi) {
            if (vi >= vec.size() || vec[vi].first.empty() || vec[vi].second <= 0.0f)
                return;
            auto it = boneIndexMap.find(vec[vi].first);
            if (it == boneIndexMap.end())
                return;
            m_skinIndices[cornerIdx * 4 + slot] = it->second;
            m_skinWeights[cornerIdx * 4 + slot] = vec[vi].second;
        };

        for (size_t ti = 0; ti < triCount; ++ti) {
            const auto& tri = object->triangles[ti];
            if (tri.size() < 3)
                continue;
            const dust3d::Vector3 faceNormal = ti < object->triangleNormals.size()
                ? object->triangleNormals[ti]
                : dust3d::Vector3::normal(object->vertices[tri[0]], object->vertices[tri[1]], object->vertices[tri[2]]);

            for (size_t j = 0; j < 3; ++j) {
                const size_t vi = tri[j];
                const size_t cIdx = ti * 3 + j;
                const auto& p = object->vertices[vi];
                m_positions[cIdx * 3 + 0] = static_cast<float>(p.x());
                m_positions[cIdx * 3 + 1] = static_cast<float>(p.y());
                m_positions[cIdx * 3 + 2] = static_cast<float>(p.z());

                dust3d::Vector3 n = faceNormal;
                if (triVertNormals && ti < triVertNormals->size() && j < (*triVertNormals)[ti].size()) {
                    const auto& vn = (*triVertNormals)[ti][j];
                    if (vn.lengthSquared() > 1e-12)
                        n = vn;
                }
                m_normals[cIdx * 3 + 0] = static_cast<float>(n.x());
                m_normals[cIdx * 3 + 1] = static_cast<float>(n.y());
                m_normals[cIdx * 3 + 2] = static_cast<float>(n.z());

                dust3d::Color col = finalVertexColors[vi];
                if (!vertexOcclusion.empty() && vi < vertexOcclusion.size()) {
                    col = dust3d::bakedShade(col, vertexOcclusion[vi], n, 0.55);
                }
                m_colors[cIdx * 3 + 0] = static_cast<float>(std::clamp(col.r(), 0.0, 1.0));
                m_colors[cIdx * 3 + 1] = static_cast<float>(std::clamp(col.g(), 0.0, 1.0));
                m_colors[cIdx * 3 + 2] = static_cast<float>(std::clamp(col.b(), 0.0, 1.0));

                if (hasBoneBindings) {
                    writeBone(cIdx, 0, object->vertexBone1, vi);
                    writeBone(cIdx, 1, object->vertexBone2, vi);
                    writeBone(cIdx, 2, object->vertexBone3, vi);
                    writeBone(cIdx, 3, object->vertexBone4, vi);
                    float wSum = m_skinWeights[cIdx * 4 + 0] + m_skinWeights[cIdx * 4 + 1]
                        + m_skinWeights[cIdx * 4 + 2] + m_skinWeights[cIdx * 4 + 3];
                    if (wSum > 1e-6f) {
                        for (size_t s = 0; s < 4; ++s)
                            m_skinWeights[cIdx * 4 + s] /= wSum;
                    } else {
                        m_skinIndices[cIdx * 4 + 0] = 0;
                        m_skinWeights[cIdx * 4 + 0] = 1.0f;
                    }
                }
            }
        }

        // Build clean quad+tri wireframe line segment list from triangleAndQuads
        m_wireframePositions.clear();
        const auto& polyList = object->triangleAndQuads.empty() ? object->triangles : object->triangleAndQuads;
        size_t quadCount = 0;
        m_wireframePositions.reserve(polyList.size() * 4 * 6);
        for (const auto& face : polyList) {
            if (face.size() == 4)
                ++quadCount;
            if (face.size() < 3)
                continue;
            for (size_t j = 0; j < face.size(); ++j) {
                const auto& a = object->vertices[face[j]];
                const auto& b = object->vertices[face[(j + 1) % face.size()]];
                m_wireframePositions.push_back(static_cast<float>(a.x()));
                m_wireframePositions.push_back(static_cast<float>(a.y()));
                m_wireframePositions.push_back(static_cast<float>(a.z()));
                m_wireframePositions.push_back(static_cast<float>(b.x()));
                m_wireframePositions.push_back(static_cast<float>(b.y()));
                m_wireframePositions.push_back(static_cast<float>(b.z()));
            }
        }

        // Pack rig bones array
        val bonesArr = val::array();
        if (m_hasRig) {
            for (size_t i = 0; i < m_lastRig.bones.size(); ++i) {
                const auto& b = m_lastRig.bones[i];
                val boneObj = val::object();
                boneObj.set("name", b.name);
                boneObj.set("parent", b.parent);
                boneObj.set("posX", b.posX);
                boneObj.set("posY", b.posY);
                boneObj.set("posZ", b.posZ);
                boneObj.set("endX", b.endX);
                boneObj.set("endY", b.endY);
                boneObj.set("endZ", b.endZ);
                float dx = b.endX - b.posX, dy = b.endY - b.posY, dz = b.endZ - b.posZ;
                boneObj.set("length", std::sqrt(dx * dx + dy * dy + dz * dz));
                bonesArr.set(i, boneObj);
            }
        }

        m_lastObject = std::move(object);
        auto t1 = std::chrono::steady_clock::now();
        double ms = std::chrono::duration<double, std::milli>(t1 - t0).count();

        result.set("success", true);
        result.set("empty", false);
        result.set("vertexCount", static_cast<uint32_t>(m_lastObject->vertices.size()));
        result.set("cornerCount", static_cast<uint32_t>(cornerCount));
        result.set("triangleCount", static_cast<uint32_t>(triCount));
        result.set("quadCount", static_cast<uint32_t>(quadCount));
        result.set("hasRig", m_hasRig);
        result.set("rigType", m_lastRig.type);
        result.set("rigError", rigError);
        result.set("buildMs", ms);
        result.set("bones", bonesArr);
        result.set("positions", val(emscripten::typed_memory_view(m_positions.size(), m_positions.data())));
        result.set("normals", val(emscripten::typed_memory_view(m_normals.size(), m_normals.data())));
        result.set("colors", val(emscripten::typed_memory_view(m_colors.size(), m_colors.data())));
        result.set("skinIndices", val(emscripten::typed_memory_view(m_skinIndices.size(), m_skinIndices.data())));
        result.set("skinWeights", val(emscripten::typed_memory_view(m_skinWeights.size(), m_skinWeights.data())));
        result.set("wireframePositions", val(emscripten::typed_memory_view(m_wireframePositions.size(), m_wireframePositions.data())));
        return result;
    }

    emscripten::val listAnimations(const std::string& rigType)
    {
        using emscripten::val;
        val arr = val::array();
        const auto& catalog = dust3d::animation::clipCatalog();
        size_t idx = 0;
        for (const auto& [name, info] : catalog) {
            if (info.alias)
                continue;
            if (!rigType.empty() && info.rig != rigType)
                continue;
            val item = val::object();
            item.set("name", name);
            item.set("rig", info.rig);
            item.set("duration", info.duration);
            item.set("samples", info.samples);
            item.set("loop", info.loop);
            arr.set(idx++, item);
        }
        return arr;
    }

    emscripten::val generateAnimation(const std::string& clipName, bool withSound)
    {
        using emscripten::val;
        val res = val::object();
        res.set("success", false);

        if (!m_hasRig || m_lastRig.bones.empty()) {
            res.set("error", std::string("No active rig"));
            return res;
        }

        auto params = dust3d::AnimationGenerator::defaultParameters(clipName);
        dust3d::RigAnimationClip clip;
        if (!dust3d::AnimationGenerator::generate(m_lastRig, m_lastInverseBindMatrices, clip, clipName, params)) {
            res.set("error", std::string("Failed to generate clip: ") + clipName);
            return res;
        }

        const size_t boneCount = m_lastRig.bones.size();
        const size_t frameCount = clip.frames.size();
        m_animTimes.resize(frameCount);
        m_animSkinMatrices.resize(frameCount * boneCount * 16);
        m_animWorldMatrices.resize(frameCount * boneCount * 16);

        const dust3d::Matrix4x4 identity;
        for (size_t fi = 0; fi < frameCount; ++fi) {
            const auto& frame = clip.frames[fi];
            m_animTimes[fi] = frame.time;
            for (size_t bi = 0; bi < boneCount; ++bi) {
                const auto& bname = m_lastRig.bones[bi].name;
                auto skinIt = frame.boneSkinMatrices.find(bname);
                const double* skinPtr = (skinIt != frame.boneSkinMatrices.end()) ? skinIt->second.constData() : identity.constData();
                auto worldIt = frame.boneWorldTransforms.find(bname);
                const double* worldPtr = (worldIt != frame.boneWorldTransforms.end()) ? worldIt->second.constData() : identity.constData();

                size_t offset = (fi * boneCount + bi) * 16;
                for (size_t k = 0; k < 16; ++k) {
                    m_animSkinMatrices[offset + k] = static_cast<float>(skinPtr[k]);
                    m_animWorldMatrices[offset + k] = static_cast<float>(worldPtr[k]);
                }
            }
        }

        m_lastWavBytes.clear();
        if (withSound) {
            auto events = dust3d::SoundEventDetector::detect(clip, clipName, params);
            if (!events.empty()) {
                auto soundData = dust3d::SoundGenerator::generate(events, clip.durationSeconds, dust3d::SurfaceMaterial::Dirt);
                m_lastWavBytes = dust3d::SoundGenerator::encodeWav(soundData);
            }
        }

        res.set("success", true);
        res.set("name", clipName);
        res.set("duration", clip.durationSeconds);
        res.set("loop", clip.loop);
        res.set("movementSpeed", clip.movementSpeed);
        res.set("movementDirectionX", clip.movementDirectionX);
        res.set("movementDirectionZ", clip.movementDirectionZ);
        res.set("frameCount", static_cast<uint32_t>(frameCount));
        res.set("boneCount", static_cast<uint32_t>(boneCount));
        res.set("times", val(emscripten::typed_memory_view(m_animTimes.size(), m_animTimes.data())));
        res.set("skinMatrices", val(emscripten::typed_memory_view(m_animSkinMatrices.size(), m_animSkinMatrices.data())));
        res.set("worldMatrices", val(emscripten::typed_memory_view(m_animWorldMatrices.size(), m_animWorldMatrices.data())));
        res.set("wavBytes", val(emscripten::typed_memory_view(m_lastWavBytes.size(), m_lastWavBytes.data())));
        return res;
    }

    emscripten::val readDs3(const emscripten::val& uint8Array)
    {
        using emscripten::val;
        val res = val::object();
        res.set("success", false);

        std::vector<uint8_t> rawBytes = emscripten::convertJSArrayToNumberVector<uint8_t>(uint8Array);
        if (rawBytes.empty()) {
            res.set("error", std::string("Empty .ds3 file"));
            return res;
        }

        dust3d::Ds3FileReader reader(rawBytes.data(), rawBytes.size());
        std::vector<uint8_t> xmlBytes;
        reader.loadItem("model.xml", &xmlBytes);
        if (xmlBytes.empty()) {
            res.set("error", std::string("model.xml not found in .ds3 archive"));
            return res;
        }
        std::string modelXml(reinterpret_cast<const char*>(xmlBytes.data()), xmlBytes.size());

        m_lastCanvasPng.clear();
        reader.loadItem("canvas.png", &m_lastCanvasPng);

        res.set("success", true);
        res.set("modelXml", modelXml);
        res.set("canvasPng", val(emscripten::typed_memory_view(m_lastCanvasPng.size(), m_lastCanvasPng.data())));
        return res;
    }

    emscripten::val writeDs3(const std::string& xmlString)
    {
        using emscripten::val;
        dust3d::Ds3FileWriter writer;
        writer.add("model.xml", "model", xmlString.data(), xmlString.size());
        m_lastDs3Bytes.clear();
        writer.save(m_lastDs3Bytes);
        return val(emscripten::typed_memory_view(m_lastDs3Bytes.size(), m_lastDs3Bytes.data()));
    }

    std::string exportObj()
    {
        if (!m_lastObject || m_lastObject->vertices.empty())
            return "";
        std::ostringstream oss;
        oss << "# Exported from Dust3D Web (WASM)\n";
        oss << std::fixed << std::setprecision(6);
        for (size_t i = 0; i < m_lastObject->vertices.size(); ++i) {
            const auto& v = m_lastObject->vertices[i];
            oss << "v " << v.x() << " " << v.y() << " " << v.z();
            if (i < m_lastObject->vertexColors.size()) {
                const auto& c = m_lastObject->vertexColors[i];
                oss << " " << c.r() << " " << c.g() << " " << c.b();
            }
            oss << "\n";
        }
        const auto& faces = m_lastObject->triangleAndQuads.empty()
            ? m_lastObject->triangles
            : m_lastObject->triangleAndQuads;
        for (const auto& f : faces) {
            if (f.size() < 3)
                continue;
            oss << "f";
            for (size_t idx : f) {
                oss << " " << (idx + 1);
            }
            oss << "\n";
        }
        return oss.str();
    }
#endif

private:
    std::unique_ptr<dust3d::MeshGenerator::GeneratedCacheContext> m_cacheContext;
    std::unique_ptr<dust3d::Object> m_lastObject;
    dust3d::RigStructure m_lastRig;
    bool m_hasRig = false;
    std::map<std::string, dust3d::Matrix4x4> m_lastInverseBindMatrices;

    std::vector<float> m_positions;
    std::vector<float> m_normals;
    std::vector<float> m_colors;
    std::vector<uint16_t> m_skinIndices;
    std::vector<float> m_skinWeights;
    std::vector<float> m_wireframePositions;

    std::vector<float> m_animTimes;
    std::vector<float> m_animSkinMatrices;
    std::vector<float> m_animWorldMatrices;
    std::vector<uint8_t> m_lastWavBytes;
    std::vector<uint8_t> m_lastDs3Bytes;
    std::vector<uint8_t> m_lastCanvasPng;
    std::map<std::string, dust3d::MeshGenerator::ImportedModelData> m_importedModels;
};

#ifdef __EMSCRIPTEN__
EMSCRIPTEN_BINDINGS(dust3d_wasm)
{
    emscripten::class_<Dust3DEngine>("Dust3DEngine")
        .constructor<>()
        .function("resetCache", &Dust3DEngine::resetCache)
        .function("setImportedModel", &Dust3DEngine::setImportedModel)
        .function("removeImportedModel", &Dust3DEngine::removeImportedModel)
        .function("clearImportedModels", &Dust3DEngine::clearImportedModels)
        .function("generate", &Dust3DEngine::generate)
        .function("listAnimations", &Dust3DEngine::listAnimations)
        .function("generateAnimation", &Dust3DEngine::generateAnimation)
        .function("readDs3", &Dust3DEngine::readDs3)
        .function("writeDs3", &Dust3DEngine::writeDs3)
        .function("exportObj", &Dust3DEngine::exportObj);
}
#endif
